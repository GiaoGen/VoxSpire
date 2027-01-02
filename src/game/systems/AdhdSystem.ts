import type { AdhdContext, MergedAdhdDecision } from '@/ai/prompts';
import {
  computeAdhdJumpScore,
  evaluateAdhdFallback,
  type AdhdJudgeDecision,
} from '@/combat-math/adhdScoring';
import { pickRandomAdhdSeed } from '@/config/adhdSeeds';
import type { AdhdNodeItem, AdhdStateSnapshot } from '@/game/core/types';
import { pickL } from '@/locales/i18n';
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
/** In merged-analyze mode, only fire `/api/adhd-judge` as a long-pause safety net */
const MERGED_MODE_SAFETY_PAUSE_SEC = 18.0;
const RAGE_PENALTY_SEC = 6.0;
const SINGLE_RICH_EN_MIN_WORDS = 7;
const SINGLE_RICH_ZH_MIN_CHARS = 18;

/**
 * Counts space-delimited words for English utterances.
 */
export function countAdhdWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Determines whether a single buffered utterance is rich enough to flush
 * early to `/api/adhd-judge` without waiting for a 2nd utterance:
 * - en-US: requires >= 7 words
 * - zh-CN: requires >= 18 non-whitespace characters
 */
export function isSingleRichSentence(
  text: string,
  locale: LocaleCode
): boolean {
  if (locale === 'en-US') {
    return countAdhdWords(text) >= SINGLE_RICH_EN_MIN_WORDS;
  }
  return text.replace(/\s+/g, '').length >= SINGLE_RICH_ZH_MIN_CHARS;
}

/**
 * Pure-TS asynchronous sliding-window Logic Drift engine for ADHD Mode.
 * V2.0: Prefers receiving `adhdDecision` merged inside `/api/analyze` to avoid
 * duplicate LLM calls per turn, falling back to `/api/adhd-judge` only on
 * long pauses when no merged decision arrived. Zero BYOK headers sent.
 */
export class AdhdSystem {
  private active = false;
  private mergedAnalyzeMode = false;
  private locale: LocaleCode = 'en-US';
  private seedWord = 'Iced Coffee';
  private seedEmoji = '☕';
  private chain: AdhdNodeItem[] = [];
  private domainsVisited: string[] = [];
  private currentDrift = 0;
  private maxDrift = 0;
  private streak = 0;
  private orbitCount = 0;
  private logicBreaks = 0;
  private comebacks = 0;
  private round = 1;
  private pendingRejectedTarget: string | null = null;
  private rageRemainingSec = 0;

  private pendingUtterances: string[] = [];
  private contextTailUtterances: string[] = [];
  private waitTimerSec = 0;
  private judgeInFlight = false;
  private lastSource: 'llm' | 'fallback' | 'idle' = 'idle';
  private runSeq = 0;
  private nodeUid = 0;
  private abortController: AbortController | null = null;

  /** @deprecated V2.0 removes client BYOK headers to prevent SSRF; kept as no-op for API compatibility. */
  setByokConfig(_cfg: Partial<ByokConfig>): void {
    void _cfg;
  }

  /**
   * Enables merged `/api/analyze` mode so `update()` does not fire duplicate
   * `/api/adhd-judge` requests during normal speech (only long-pause safety net).
   */
  setMergedAnalyzeMode(enabled: boolean): void {
    this.mergedAnalyzeMode = enabled;
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
  }

  getLocale(): LocaleCode {
    return this.locale;
  }

  getStatusLabel(locale?: LocaleCode): string {
    const loc = locale ?? this.locale;
    if (!this.active) {
      return pickL(loc, 'ADHD Drift Inactive', 'ADHD 模式未开启');
    }
    if (this.rageRemainingSec > 0) {
      return pickL(
        loc,
        `Swarm Enraged (${Math.ceil(this.rageRemainingSec)}s)`,
        `怪群暴怒中 (${Math.ceil(this.rageRemainingSec)}s)`
      );
    }
    return pickL(
      loc,
      `Drifting from ${this.seedWord} (${this.currentDrift}%)`,
      `从「${this.seedWord}」发散中 (${this.currentDrift}%)`
    );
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

  /**
   * Builds the compact `adhdContext` payload attached to `/api/analyze`
   * so both Wow/content evaluation and ADHD drift judging happen in 1 LLM call.
   */
  getAnalyzeContext(): AdhdContext | null {
    if (!this.active) return null;
    const labels = this.chain.map((n) => n.label);
    const currentNode = labels[labels.length - 1] ?? this.seedWord;
    return {
      seedWord: this.seedWord,
      currentNode,
      visitedNodes: labels,
      recentChain: labels.slice(-8),
      round: this.round,
      domainsVisited: [...this.domainsVisited],
      pendingRejectedTarget: this.pendingRejectedTarget,
    };
  }

  /**
   * Consumes a merged `adhdDecision` returned by `/api/analyze` and updates
   * ADHD chain, drift, streak, rage, and score without an extra `/api/adhd-judge` call.
   */
  applyMergedDecision(
    merged: MergedAdhdDecision,
    opts: AdhdSystemUpdateOpts,
    source: 'llm' | 'fallback' = 'llm'
  ): void {
    if (!this.active) return;
    this.pendingUtterances.length = 0;
    this.waitTimerSec = 0;
    this.round += 1;

    const fromNode =
      this.chain[this.chain.length - 1]?.label ?? this.seedWord;
    const isComeback =
      Boolean(this.pendingRejectedTarget) &&
      (merged.verdict === 'logical_leap' || merged.verdict === 'minor_step');

    const verdict: AdhdJudgeDecision['verdict'] =
      merged.verdict === 'nonsense_jump'
        ? 'logic_break'
        : merged.verdict === 'same_topic'
          ? 'orbit_stay'
          : isComeback
            ? 'comeback'
            : 'valid_jump';

    const driftFromSeed =
      typeof merged.driftFromSeed === 'number'
        ? Math.max(0, Math.min(100, Math.round(merged.driftFromSeed)))
        : Math.min(
            99,
            Math.max(
              this.currentDrift,
              this.currentDrift + Math.round(merged.distanceDelta)
            )
          );

    const logicScore =
      typeof merged.logicScore === 'number'
        ? Math.max(0, Math.min(100, Math.round(merged.logicScore)))
        : verdict === 'logic_break'
          ? 30
          : verdict === 'orbit_stay'
            ? 65
            : merged.verdict === 'logical_leap'
              ? 88
              : 74;

    const domain =
      merged.domain?.trim() ||
      (this.locale === 'en-US' ? 'General' : '生活联想');
    const isNewDomain =
      (verdict === 'valid_jump' || verdict === 'comeback') &&
      !this.domainsVisited.includes(domain);

    const decision: AdhdJudgeDecision = {
      verdict,
      newNode:
        verdict === 'valid_jump' || verdict === 'comeback'
          ? merged.nextNode || null
          : null,
      domain,
      logicScore,
      driftFromSeed,
      stepNovelty:
        verdict === 'orbit_stay'
          ? 20
          : merged.verdict === 'logical_leap'
            ? 85
            : 65,
      bridgeSummary:
        merged.bridgeReason ||
        merged.rebuttal ||
        (this.locale === 'en-US'
          ? `Drifted from "${fromNode}"`
          : `由「${fromNode}」发散`),
      rejectedTarget:
        verdict === 'logic_break' ? merged.nextNode || null : null,
      isNewDomain,
      source,
    };

    this.commitDecision(decision, fromNode, opts, merged.scoreBonus);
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

    if (opts?.locale) {
      this.locale = opts.locale;
    }
    const fallbackSeed = pickRandomAdhdSeed(null, this.locale);
    const isEn = this.locale === 'en-US';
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
    this.round = 1;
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
    this.locale = opts.locale;
    const safeDt = Math.max(0, dt);

    if (this.rageRemainingSec > 0) {
      this.rageRemainingSec = Math.max(0, this.rageRemainingSec - safeDt);
    }

    if (this.pendingUtterances.length === 0 || this.judgeInFlight) {
      return;
    }

    this.waitTimerSec += safeDt;

    // In V2.0 merged-analyze mode, `/api/analyze` carries `adhdContext` and delivers `adhdDecision`.
    // Only dispatch standalone `/api/adhd-judge` on a long pause if no merged result arrived.
    if (this.mergedAnalyzeMode) {
      if (this.waitTimerSec >= MERGED_MODE_SAFETY_PAUSE_SEC) {
        const batch = [...this.pendingUtterances];
        this.pendingUtterances.length = 0;
        this.waitTimerSec = 0;
        this.dispatchJudge(batch, opts);
      }
      return;
    }

    const hasEnoughSentences =
      this.pendingUtterances.length >= SLIDING_WINDOW_MIN_UTTERANCES;
    const reachedWindowTimeout = this.waitTimerSec >= SLIDING_WINDOW_FLUSH_SEC;
    const singleRichSentence =
      this.pendingUtterances.length === 1 &&
      isSingleRichSentence(this.pendingUtterances[0], opts.locale) &&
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

  private commitDecision(
    decision: AdhdJudgeDecision,
    fromNode: string,
    opts: AdhdSystemUpdateOpts,
    extraScoreBonus = 0
  ): void {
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
      this.rageRemainingSec = 0;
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

    const totalPoints = Math.max(scoreRes.points, Math.round(extraScoreBonus));

    this.currentDrift = decision.driftFromSeed;
    this.maxDrift = Math.max(this.maxDrift, decision.driftFromSeed);

    this.chain.push({
      id: `adhd_node_${++this.nodeUid}`,
      label: decision.newNode,
      domain: decision.domain,
      driftFromSeed: decision.driftFromSeed,
      logicScore: decision.logicScore,
      points: totalPoints,
      isComeback,
    });

    const triggersCardReward =
      isComeback || (isNewDomain && decision.driftFromSeed >= 65);

    opts.onResult({
      decision: { ...decision, isNewDomain },
      points: totalPoints,
      fromNode,
      toNode: decision.newNode,
      streak: this.streak,
      orbitCount: 0,
      triggersRagePenalty: false,
      triggersCardReward,
    });
  }

  private dispatchJudge(batch: string[], opts: AdhdSystemUpdateOpts): void {
    const seq = this.runSeq;
    const chainLabels = this.chain.map((n) => n.label);
    const fromNode = chainLabels[chainLabels.length - 1] ?? this.seedWord;
    const domainsSnapshot = [...this.domainsVisited];
    const pendingRejected = this.pendingRejectedTarget;
    const speechContext =
      batch.length === 1 && this.contextTailUtterances.length >= 2
        ? [
            this.contextTailUtterances[this.contextTailUtterances.length - 2],
            ...batch,
          ]
        : batch;

    const applyDecision = (decision: AdhdJudgeDecision) => {
      if (!this.active || seq !== this.runSeq) return;
      this.round += 1;
      this.commitDecision(decision, fromNode, opts);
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
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            seedWord: this.seedWord,
            chain: chainLabels,
            domainsVisited: domainsSnapshot,
            pendingRejectedTarget: pendingRejected,
            recentUtterances: speechContext,
            language: opts.locale,
            locale: opts.locale,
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
