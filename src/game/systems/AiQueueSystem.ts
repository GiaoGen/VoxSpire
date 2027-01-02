import {
  buildFallbackStrawman,
  pickFallbackRebuttal,
} from '@/ai/fallbacks';
import type { AdhdContext, MergedAdhdDecision } from '@/ai/prompts';
import type { AnalyzeResponse } from '@/ai/schemas';
import { evaluateLocalContentValue } from '@/combat-math/contentValue';
import { matchesCounterKeywords } from '@/combat-math/keywordMatch';
import { evaluateLocalWow } from '@/combat-math/localWow';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { MonsterBubble } from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';
import type { ByokConfig } from '@/voice/types';

export interface AiQueueUtterance {
  id: string;
  text: string;
}

export type AnalyzeResponseWithAdhd = AnalyzeResponse & {
  adhdDecision?: MergedAdhdDecision | null;
};

export interface AiQueueUpdateContext {
  locale: LocaleCode;
  mode?: 'free' | 'topic';
  topic?: string;
  activeBubbles: readonly MonsterBubble[];
  wowOnCooldown: boolean;
  needStrawman: boolean;
  /** Optional ADHD context merged into the same `/api/analyze` call */
  adhdContext?: AdhdContext | null;
  /** Optional immediate flush trigger (e.g. charge burst / highlight) */
  forceFlush?: boolean;
  getLiveBubbleIds: () => ReadonlySet<string>;
  onResult: (
    result: AnalyzeResponseWithAdhd,
    source: 'llm' | 'fallback'
  ) => void;
}

interface AnalyzeApiEnvelope {
  ok?: boolean;
  source?: 'llm' | 'fallback';
  data?: AnalyzeResponseWithAdhd;
}

const MAX_RECENT_UTTERANCES = 6;
const MAX_RECENT_REBUTTALS = 10;

/** V2.0 cost-optimized default throttle: 3 utterances OR 10.0s window */
export const AI_QUEUE_DEFAULT_MIN_UTTERANCES = 3;
export const AI_QUEUE_DEFAULT_MAX_INTERVAL_SEC = 10.0;

/**
 * Manages the async `/api/analyze` queue (V2.0):
 * - Accumulates last 6 valid utterances
 * - Default flush window: >= 3 new utterances OR >= 1 new utterance after 10.0s
 * - Supports instant priority flush for highlight/charge bursts without blocking 0ms combat
 * - Optionally attaches `adhdContext` to merge ADHD judging into the same LLM call
 * - Enforces max 1 in-flight request with AbortController timeout
 * - Zero BYOK headers sent (server-managed routing only)
 */
export class AiQueueSystem {
  inFlight = false;
  lastSource: 'llm' | 'fallback' | 'idle' = 'idle';

  private readonly minUtterances: number;
  private readonly maxIntervalSec: number;

  private recentUtterances: AiQueueUtterance[] = [];
  private recentRebuttalTexts: string[] = [];
  private unflushedCount = 0;
  private priorityFlushRequested = false;
  private timeSinceLastReqSec = 0;

  private abortController: AbortController | null = null;
  private sessionGen = 0;
  private destroyed = false;

  constructor(opts?: { minUtterances?: number; maxIntervalSec?: number }) {
    this.minUtterances =
      opts?.minUtterances ?? AI_QUEUE_DEFAULT_MIN_UTTERANCES;
    this.maxIntervalSec =
      opts?.maxIntervalSec ?? AI_QUEUE_DEFAULT_MAX_INTERVAL_SEC;
  }

  /** @deprecated V2.0 removes client BYOK headers to eliminate SSRF risk; kept as no-op for API compatibility. */
  setByokConfig(_config: Partial<ByokConfig>): void {
    void _config;
  }

  pushUtterance(
    id: string,
    text: string,
    opts?: { priority?: boolean }
  ): void {
    if (this.destroyed) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    this.recentUtterances.push({
      id: id.slice(0, 80),
      text: trimmed.slice(0, 600),
    });
    if (this.recentUtterances.length > MAX_RECENT_UTTERANCES) {
      this.recentUtterances.shift();
    }
    this.unflushedCount += 1;
    if (opts?.priority) {
      this.priorityFlushRequested = true;
    }
  }

  update(dt: number, ctx: AiQueueUpdateContext): void {
    if (this.destroyed) return;
    const safeDt = Math.max(0, dt);
    this.timeSinceLastReqSec += safeDt;

    if (this.inFlight || this.unflushedCount <= 0) return;

    const readyByCount = this.unflushedCount >= this.minUtterances;
    const readyByTime =
      this.unflushedCount >= 1 &&
      this.timeSinceLastReqSec >= this.maxIntervalSec;
    const readyByPriority =
      this.unflushedCount >= 1 &&
      (Boolean(ctx.forceFlush) || this.priorityFlushRequested);

    if (!readyByCount && !readyByTime && !readyByPriority) return;

    this.dispatchAnalyze(ctx);
  }

  reset(): void {
    this.sessionGen += 1;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.inFlight = false;
    this.lastSource = 'idle';
    this.recentUtterances = [];
    this.recentRebuttalTexts = [];
    this.unflushedCount = 0;
    this.priorityFlushRequested = false;
    this.timeSinceLastReqSec = 0;
  }

  destroy(): void {
    this.destroyed = true;
    this.reset();
  }

  private dispatchAnalyze(ctx: AiQueueUpdateContext): void {
    this.inFlight = true;
    this.unflushedCount = 0;
    this.priorityFlushRequested = false;
    this.timeSinceLastReqSec = 0;

    const gen = this.sessionGen;
    const utterancesSnapshot = this.recentUtterances.map((u) => ({
      id: u.id,
      text: u.text,
    }));
    const bubblesSnapshot = ctx.activeBubbles.slice(0, 10).map((b) => ({
      id: b.id.slice(0, 80),
      text: b.text.slice(0, 120),
      kind: b.kind,
      counterKeywords: b.counterKeywords
        .slice(0, 10)
        .map((k) => k.slice(0, 24)),
    }));
    const capturedBubbleIds = new Set(bubblesSnapshot.map((b) => b.id));

    const controller = new AbortController();
    this.abortController = controller;
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, ENGINE_CONSTANTS.AI_ANALYZE_TIMEOUT_MS);

    const payload: Record<string, unknown> = {
      mode: ctx.mode ?? 'free',
      topic: ctx.topic ?? '',
      language: ctx.locale,
      recentUtterances: utterancesSnapshot,
      activeBubbles: bubblesSnapshot.map((b) => ({
        id: b.id,
        text: b.text,
        kind: b.kind,
        counterKeywords: b.counterKeywords,
      })),
      bossQuestion: null,
      wowOnCooldown: ctx.wowOnCooldown,
      needStrawman: ctx.needStrawman,
    };

    if (ctx.adhdContext) {
      payload.adhdContext = ctx.adhdContext;
    }

    void (async () => {
      let result: AnalyzeResponseWithAdhd | null = null;
      let source: 'llm' | 'fallback' = 'fallback';

      try {
        if (typeof fetch === 'function') {
          const resp = await fetch('/api/analyze', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          if (resp.ok) {
            const json = (await resp.json()) as AnalyzeApiEnvelope;
            if (json && json.ok && json.data) {
              result = json.data;
              source = json.source === 'llm' ? 'llm' : 'fallback';
            }
          }
        }
      } catch {
        // Offline, timeout, or network error -> seamless local fallback below
      } finally {
        clearTimeout(timeoutId);
        if (this.abortController === controller) {
          this.abortController = null;
        }
      }

      if (this.destroyed || gen !== this.sessionGen) {
        return;
      }

      this.inFlight = false;

      if (!result) {
        // Simulate gentle 800ms async delay on offline fallback so delayed bonus popup feels natural
        await new Promise((resolve) => setTimeout(resolve, 800));
        if (this.destroyed || gen !== this.sessionGen) {
          return;
        }
        result = this.buildLocalFallback(
          utterancesSnapshot,
          bubblesSnapshot,
          ctx.locale,
          ctx.mode ?? 'free',
          ctx.topic,
          ctx.wowOnCooldown,
          ctx.needStrawman
        );
        source = 'fallback';
      } else if (!result.contentEval) {
        result = {
          ...result,
          contentEval: evaluateLocalContentValue(utterancesSnapshot, {
            locale: ctx.locale,
            mode: ctx.mode ?? 'free',
            topic: ctx.topic,
          }),
        };
      }

      // Filter stale countersTargets whose bubbles already died/broke while in-flight
      const liveIds = ctx.getLiveBubbleIds();
      const filteredTargets = Array.isArray(result.countersTargets)
        ? result.countersTargets.filter(
            (id) =>
              id === 'boss' ||
              (capturedBubbleIds.has(id) && liveIds.has(id))
          )
        : [];

      const sanitized: AnalyzeResponseWithAdhd = {
        ...result,
        countersTargets: filteredTargets,
      };

      if (sanitized.rebuttal?.text) {
        this.rememberRebuttal(sanitized.rebuttal.text);
      }

      this.lastSource = source;
      ctx.onResult(sanitized, source);
    })();
  }

  private rememberRebuttal(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.recentRebuttalTexts.push(trimmed);
    if (this.recentRebuttalTexts.length > MAX_RECENT_REBUTTALS) {
      this.recentRebuttalTexts.shift();
    }
  }

  private buildLocalFallback(
    utterances: readonly AiQueueUtterance[],
    bubbles: ReadonlyArray<{
      id: string;
      text: string;
      counterKeywords: string[];
    }>,
    locale: LocaleCode,
    mode: 'free' | 'topic',
    topic: string | undefined,
    wowOnCooldown: boolean,
    needStrawman: boolean
  ): AnalyzeResponse {
    const latest = utterances[utterances.length - 1];
    const latestText = latest?.text ?? '';

    const wowEval =
      !wowOnCooldown && latestText
        ? evaluateLocalWow(latestText, locale)
        : {
            triggered: false,
            wowType: 'NONE' as const,
            score: 0,
            quoteSnippet: '',
            comment: '',
          };

    const countersTargets: string[] = [];
    if (latestText) {
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        if (b.counterKeywords.length === 0) continue;
        const match = matchesCounterKeywords(
          latestText,
          b.counterKeywords,
          locale
        );
        if (match.matched) {
          countersTargets.push(b.id);
        }
      }
    }

    const pickedRebuttal = pickFallbackRebuttal(
      locale,
      latestText || undefined,
      this.recentRebuttalTexts
    );

    const strawman =
      needStrawman && latestText
        ? buildFallbackStrawman(locale, latestText)
        : null;

    const contentEval = evaluateLocalContentValue(utterances, {
      locale,
      mode,
      topic,
    });

    return {
      wow: {
        triggered: wowEval.triggered && wowEval.score >= 3,
        utteranceId: latest?.id ?? '',
        wowType: wowEval.triggered ? wowEval.wowType : 'NONE',
        score: wowEval.triggered ? wowEval.score : 0,
        quoteSnippet: wowEval.triggered ? wowEval.quoteSnippet : '',
        comment: wowEval.triggered ? wowEval.comment : '',
      },
      rebuttal: {
        text: pickedRebuttal.text,
        tone: pickedRebuttal.tone,
        counterKeywords: [...pickedRebuttal.counterKeywords],
      },
      strawman,
      countersTargets,
      contentEval,
    };
  }
}
