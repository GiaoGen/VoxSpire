import {
  computeAdhdJumpScore,
  evaluateAdhdFallback,
  type AdhdJudgeDecision,
} from '@/combat-math/adhdScoring';
import { pickRandomAdhdSeed } from '@/config/adhdSeeds';
import type { AdhdNodeItem, AdhdStateSnapshot } from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';
import type { ByokConfig } from '@/voice/types';

export interface AdhdJudgeResultEvent {
  decision: AdhdJudgeDecision;
  points: number;
  fromNode: string;
  toNode: string | null;
  streak: number;
  orbitCount: number;
  triggersRagePenalty: boolean;
  triggersCardReward: boolean;
}

export interface AdhdSystemUpdateOpts {
  locale: LocaleCode;
  difficultyScoreMult: number;
  onResult: (evt: AdhdJudgeResultEvent) => void;
}

const SLIDING_WINDOW_MIN_UTTERANCES = 2;
const SLIDING_WINDOW_FLUSH_SEC = 7.5;
const RAGE_PENALTY_SEC = 6.0;

/**
 * Pure-TS asynchronous sliding-window Logic Drift engine for ADHD Mode.
 * - Buffers spoken utterances without ever blocking 0ms combat.
 * - Every 2 utterances (or 7.5s after at least 1 utterance), asynchronously calls
 *   `/api/adhd-judge` with the seed word, confirmed chain, visited domains, and
 *   any pending rejected target (for epic comeback redemption!).
 * - Option B hardcore penalty: a logic break resets streak and triggers 6s of
 *   monster rage; redeeming it on the next jump triggers a 2x comeback + card!
 */
export class AdhdSystem {
  private active = false;
  private seedWord = '冰美式';
  private seedEmoji = '☕';
  private chain: AdhdNodeItem[] = [];
  private domainsVisited: string[] = [];
  private currentDrift = 0;
  private maxDrift = 0;
  private streak = 0;
  private orbitCount = 0;
  private logicBreaks = 0;
  private comebacks = 0;
  private pendingRejectedTarget: string | null = null;
  private rageRemainingSec = 0;

  private pendingUtterances: string[] = [];
  private contextTailUtterances: string[] = [];
  private waitTimerSec = 0;
  private judgeInFlight = false;
  private lastSource: 'llm' | 'fallback' | 'idle' = 'idle';
  private byokConfig: Partial<ByokConfig> = {};
  private runSeq = 0;
  private nodeUid = 0;
  private abortController: AbortController | null = null;

  setByokConfig(cfg: Partial<ByokConfig>): void {
    this.byokConfig = { ...this.byokConfig, ...cfg };
  }

  isActive(): boolean {
    return this.active;
  }

  isEnraged(): boolean {
    return this.active && this.rageRemainingSec > 0;
  }

  getSeedWord(): string {
    return this.seedWord;
  }

  getMaxDrift(): number {
    return this.maxDrift;
  }

  getChainLabels(): string[] {
    return this.chain.map((n) => n.label);
  }

  getRouteSummary(): string {
    const labels = this.chain.map((n) => n.label);
    if (labels.length === 0) return this.seedWord;
    if (labels.length <= 5) {
      return labels.join(' → ');
    }
    return `${labels[0]} → ${labels[1]} → … → ${labels[labels.length - 2]} → ${labels[labels.length - 1]}`;
  }

  disable(): void {
    this.active = false;
    this.cancelInFlight();
    this.pendingUtterances.length = 0;
    this.rageRemainingSec = 0;
  }

  reset(opts?: {
    seedWord?: string;
    seedEmoji?: string;
    seedDomain?: string;
    locale?: LocaleCode;
  }): void {
    this.runSeq += 1;
    this.cancelInFlight();

    const fallbackSeed = pickRandomAdhdSeed();
    const isEn = opts?.locale === 'en-US';
    this.active = true;
    this.seedWord =
      opts?.seedWord?.trim() ||
      (isEn ? fallbackSeed.wordEn : fallbackSeed.wordZh);
    this.seedEmoji = opts?.seedEmoji?.trim() || fallbackSeed.emoji;
    const initDomain =
      opts?.seedDomain?.trim() ||
      (isEn ? fallbackSeed.domainEn : fallbackSeed.domainZh);

    this.chain = [
      {
        id: `adhd_node_${++this.nodeUid}`,
        label: this.seedWord,
        domain: initDomain,
        driftFromSeed: 0,
        logicScore: 100,
        points: 0,
      },
    ];
    this.domainsVisited = [initDomain];
    this.currentDrift = 0;
    this.maxDrift = 0;
    this.streak = 0;
    this.orbitCount = 0;
    this.logicBreaks = 0;
    this.comebacks = 0;
    this.pendingRejectedTarget = null;
    this.rageRemainingSec = 0;
    this.pendingUtterances = [];
    this.contextTailUtterances = [];
    this.waitTimerSec = 0;
    this.judgeInFlight = false;
    this.lastSource = 'idle';
  }

  pushUtterance(text: string): void {
    if (!this.active) return;
    const clean = text.trim();
    if (!clean) return;
    this.pendingUtterances.push(clean);
    if (this.pendingUtterances.length > 5) {
      this.pendingUtterances.shift();
    }
    this.contextTailUtterances.push(clean);
    if (this.contextTailUtterances.length > 4) {
      this.contextTailUtterances.shift();
    }
    if (this.pendingUtterances.length === 1) {
      this.waitTimerSec = 0;
    }
  }

  update(dt: number, opts: AdhdSystemUpdateOpts): void {
    if (!this.active) return;
    const safeDt = Math.max(0, dt);

    if (this.rageRemainingSec > 0) {
      this.rageRemainingSec = Math.max(0, this.rageRemainingSec - safeDt);
    }

    if (this.pendingUtterances.length === 0 || this.judgeInFlight) {
      return;
    }

    this.waitTimerSec += safeDt;
    const hasEnoughSentences =
      this.pendingUtterances.length >= SLIDING_WINDOW_MIN_UTTERANCES;
    const reachedWindowTimeout = this.waitTimerSec >= SLIDING_WINDOW_FLUSH_SEC;
    // Also evaluate right away if the single utterance is already rich (>= 16 chars)
    const singleRichSentence =
      this.pendingUtterances.length === 1 &&
      this.pendingUtterances[0].replace(/\s+/g, '').length >= 18 &&
      this.waitTimerSec >= 1.6;

    if (hasEnoughSentences || reachedWindowTimeout || singleRichSentence) {
      const batch = [...this.pendingUtterances];
      this.pendingUtterances.length = 0;
      this.waitTimerSec = 0;
      this.dispatchJudge(batch, opts);
    }
  }

  getSnapshot(): AdhdStateSnapshot | null {
    if (!this.active) return null;
    const currentNode =
      this.chain[this.chain.length - 1]?.label ?? this.seedWord;
    return {
      seedWord: this.seedWord,
      seedEmoji: this.seedEmoji,
      currentNode,
      chain: this.chain.map((n) => ({ ...n })),
      domainsVisited: [...this.domainsVisited],
      currentDrift: this.currentDrift,
      maxDrift: this.maxDrift,
      streak: this.streak,
      logicBreaks: this.logicBreaks,
      comebacks: this.comebacks,
      pendingRejectedTarget: this.pendingRejectedTarget,
      rageRemainingSec: Number(this.rageRemainingSec.toFixed(1)),
      judgeInFlight: this.judgeInFlight,
      lastSource: this.lastSource,
    };
  }

  destroy(): void {
    this.active = false;
    this.cancelInFlight();
  }

  private cancelInFlight(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.judgeInFlight = false;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.byokConfig.apiKey?.trim()) {
      headers['x-ai-api-key'] = this.byokConfig.apiKey.trim();
    }
    if (this.byokConfig.baseUrl?.trim()) {
      headers['x-ai-base-url'] = this.byokConfig.baseUrl.trim();
    }
    if (this.byokConfig.llmModelFast?.trim()) {
      headers['x-llm-model-fast'] = this.byokConfig.llmModelFast.trim();
    }
    if (this.byokConfig.llmModelSmart?.trim()) {
      headers['x-llm-model-smart'] = this.byokConfig.llmModelSmart.trim();
    }
    return headers;
  }

  private dispatchJudge(
    batch: string[],
    opts: AdhdSystemUpdateOpts
  ): void {
    const seq = this.runSeq;
    const chainLabels = this.chain.map((n) => n.label);
    const fromNode = chainLabels[chainLabels.length - 1] ?? this.seedWord;
    const domainsSnapshot = [...this.domainsVisited];
    const pendingRejected = this.pendingRejectedTarget;
    // Include up to 1 previous utterance for multi-sentence bridge context
    const speechContext =
      batch.length === 1 && this.contextTailUtterances.length >= 2
        ? [
            this.contextTailUtterances[this.contextTailUtterances.length - 2],
            ...batch,
          ]
        : batch;

    const applyDecision = (decision: AdhdJudgeDecision) => {
      if (!this.active || seq !== this.runSeq) return;
      this.judgeInFlight = false;
      this.lastSource = decision.source;

      if (decision.verdict === 'logic_break') {
        this.streak = 0;
        this.orbitCount = 0;
        this.logicBreaks += 1;
        this.pendingRejectedTarget =
          decision.rejectedTarget || decision.newNode || null;
        this.rageRemainingSec = RAGE_PENALTY_SEC;
        opts.onResult({
          decision,
          points: 0,
          fromNode,
          toNode: null,
          streak: 0,
          orbitCount: 0,
          triggersRagePenalty: true,
          triggersCardReward: false,
        });
        return;
      }

      if (decision.verdict === 'orbit_stay' || !decision.newNode) {
        this.orbitCount += 1;
        opts.onResult({
          decision,
          points: 0,
          fromNode,
          toNode: null,
          streak: this.streak,
          orbitCount: this.orbitCount,
          triggersRagePenalty: false,
          triggersCardReward: false,
        });
        return;
      }

      // Valid jump OR Epic Comeback!
      const isComeback = decision.verdict === 'comeback';
      this.orbitCount = 0;
      this.streak += 1;
      if (isComeback) {
        this.comebacks += 1;
        this.pendingRejectedTarget = null;
        this.rageRemainingSec = 0; // Calm rage immediately on epic comeback!
      } else {
        this.pendingRejectedTarget = null;
      }

      const isNewDomain = !this.domainsVisited.includes(decision.domain);
      if (isNewDomain) {
        this.domainsVisited.push(decision.domain);
      }

      const scoreRes = computeAdhdJumpScore({
        driftFromSeed: decision.driftFromSeed,
        logicScore: decision.logicScore,
        streak: this.streak,
        isNewDomain,
        isComeback,
        difficultyScoreMult: opts.difficultyScoreMult,
      });

      this.currentDrift = decision.driftFromSeed;
      this.maxDrift = Math.max(this.maxDrift, decision.driftFromSeed);

      this.chain.push({
        id: `adhd_node_${++this.nodeUid}`,
        label: decision.newNode,
        domain: decision.domain,
        driftFromSeed: decision.driftFromSeed,
        logicScore: decision.logicScore,
        points: scoreRes.points,
        isComeback,
      });

      const triggersCardReward =
        isComeback || (isNewDomain && decision.driftFromSeed >= 65);

      opts.onResult({
        decision: { ...decision, isNewDomain },
        points: scoreRes.points,
        fromNode,
        toNode: decision.newNode,
        streak: this.streak,
        orbitCount: 0,
        triggersRagePenalty: false,
        triggersCardReward,
      });
    };

    if (typeof fetch !== 'function') {
      const local = evaluateAdhdFallback({
        seedWord: this.seedWord,
        chain: chainLabels,
        domainsVisited: domainsSnapshot,
        pendingRejectedTarget: pendingRejected,
        recentUtterances: speechContext,
        locale: opts.locale,
      });
      applyDecision(local);
      return;
    }

    this.judgeInFlight = true;
    const controller = new AbortController();
    this.abortController = controller;
    const timeoutId = setTimeout(() => controller.abort(), 4800);

    void (async () => {
      try {
        const resp = await fetch('/api/adhd-judge', {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({
            seedWord: this.seedWord,
            chain: chainLabels,
            domainsVisited: domainsSnapshot,
            pendingRejectedTarget: pendingRejected,
            recentUtterances: speechContext,
            language: opts.locale,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error('adhd-judge failed');
        const json = (await resp.json()) as {
          ok?: boolean;
          data?: AdhdJudgeDecision;
        };
        if (json?.ok && json.data) {
          applyDecision(json.data);
          return;
        }
        throw new Error('adhd-judge empty');
      } catch {
        const fallback = evaluateAdhdFallback({
          seedWord: this.seedWord,
          chain: chainLabels,
          domainsVisited: domainsSnapshot,
          pendingRejectedTarget: pendingRejected,
          recentUtterances: speechContext,
          locale: opts.locale,
        });
        applyDecision(fallback);
      } finally {
        clearTimeout(timeoutId);
        if (this.abortController === controller) {
          this.abortController = null;
        }
      }
    })();
  }
}
