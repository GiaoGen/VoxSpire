import {
  computeAiContentBonus,
  getMonsterBaseScore,
} from '@/config/progression';
import type { ContentEvalResult } from '@/combat-math/contentValue';
import type {
  DensityResult,
  FeverSnapshot,
  GameMode,
  MonsterId,
  ScoreBonusPopupSnapshot,
  ScoreBurstEvent,
} from '@/game/core/types';
import { t } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';

export interface ScoreSnapshot {
  totalScore: number;
  combatScore: number;
  fluencyScore: number;
  aiContentScore: number;
  speechCombo: number;
  comboMult: number;
  avgContentQuality: number;
  validUtteranceCount: number;
  recentBonusPopup: ScoreBonusPopupSnapshot | null;
  lastScoreBurst: ScoreBurstEvent | null;
  fever: FeverSnapshot;
}

const SPEECH_COMBO_TIMEOUT_SEC = 12.0;
const BONUS_POPUP_DURATION_SEC = 2.4;
const SCORE_BURST_DURATION_SEC = 2.6;

const FEVER_CHARGE_NORMAL = 0.18;
const FEVER_CHARGE_CRIT = 0.28;
const FEVER_DECAY_PER_SEC = 0.045;
const FEVER_BASE_DURATION_SEC = 8.0;
const FEVER_SCORE_MULT = 1.25;

const TIER_ACCENTS: Readonly<Record<1 | 2 | 3, string>> = {
  1: '#F5E6C4',
  2: '#FFD166',
  3: '#FF7A59',
};

export function isLegendTierTag(tag: string): boolean {
  return /神级|圆场|传说|妙语|clutch|legend|wow|break|boss|analogy|godlike|streak/i.test(
    tag
  );
}

/**
 * V1.1 / V1.3 Real-time weighted scoring system:
 * totalScore = combatScore (0ms kills/breaks/boss)
 *            + fluencyScore (0ms instant language density score)
 *            + aiContentScore (async delayed AI / offline content valuation bonus)
 *
 * V1.3 adds:
 * - 3-tier ScoreBurstEvent emission (`tier: 1 | 2 | 3`)
 * - Speech Flow Fever state machine (1.0 charge -> 8.0s + feverExtendSec @ 1.25x score)
 */
export class ScoreSystem {
  private locale: LocaleCode = 'en-US';
  private combatScore = 0;
  private fluencyScore = 0;
  private aiContentScore = 0;

  private speechCombo = 0;
  private silenceTimerSec = 0;
  private validUtteranceCount = 0;

  private contentEvalHistory: ContentEvalResult[] = [];
  private popupUid = 0;
  private activePopup: ScoreBonusPopupSnapshot | null = null;
  private popupRemainingSec = 0;

  private burstUid = 0;
  private lastScoreBurst: ScoreBurstEvent | null = null;
  private burstRemainingSec = 0;

  private feverCharge = 0;
  private feverActive = false;
  private feverRemainingSec = 0;
  private feverTotalSec = FEVER_BASE_DURATION_SEC;
  private feverExtendSec = 0;

  reset(): void {
    this.combatScore = 0;
    this.fluencyScore = 0;
    this.aiContentScore = 0;
    this.speechCombo = 0;
    this.silenceTimerSec = 0;
    this.validUtteranceCount = 0;
    this.contentEvalHistory = [];
    this.activePopup = null;
    this.popupRemainingSec = 0;
    this.lastScoreBurst = null;
    this.burstRemainingSec = 0;
    this.feverCharge = 0;
    this.feverActive = false;
    this.feverRemainingSec = 0;
    this.feverTotalSec = FEVER_BASE_DURATION_SEC;
    this.feverExtendSec = 0;
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
  }

  getLocale(): LocaleCode {
    return this.locale;
  }

  setFeverExtendSec(sec: number): void {
    this.feverExtendSec = Math.max(0, Number.isFinite(sec) ? sec : 0);
  }

  isFeverActive(): boolean {
    return this.feverActive;
  }

  getFeverMult(): number {
    return this.feverActive ? FEVER_SCORE_MULT : 1.0;
  }

  getFeverSnapshot(): FeverSnapshot {
    return {
      charge: Number(this.feverCharge.toFixed(4)),
      active: this.feverActive,
      remainingSec: Number(this.feverRemainingSec.toFixed(3)),
      totalSec: Number(this.feverTotalSec.toFixed(3)),
    };
  }

  update(effectiveDt: number, rawDt: number, speaking = false): void {
    const safeEff = Math.max(0, effectiveDt);
    const safeRaw = Math.max(0, rawDt);

    if (this.speechCombo > 0) {
      this.silenceTimerSec += safeEff;
      if (this.silenceTimerSec >= SPEECH_COMBO_TIMEOUT_SEC) {
        this.speechCombo = 0;
        this.silenceTimerSec = 0;
      }
    }

    if (this.feverActive) {
      this.feverRemainingSec = Math.max(0, this.feverRemainingSec - safeEff);
      if (this.feverRemainingSec <= 0) {
        this.feverActive = false;
        this.feverRemainingSec = 0;
        this.feverCharge = 0;
      }
    } else if (this.feverCharge > 0 && !speaking) {
      this.feverCharge = Math.max(
        0,
        this.feverCharge - FEVER_DECAY_PER_SEC * safeEff
      );
    }

    if (this.popupRemainingSec > 0) {
      this.popupRemainingSec = Math.max(0, this.popupRemainingSec - safeRaw);
      if (this.popupRemainingSec <= 0) {
        this.activePopup = null;
      }
    }

    if (this.burstRemainingSec > 0) {
      this.burstRemainingSec = Math.max(0, this.burstRemainingSec - safeRaw);
      if (this.burstRemainingSec <= 0) {
        this.lastScoreBurst = null;
      }
    }
  }

  private emitScoreBurst(
    delta: number,
    tag: string,
    opts?: { forceTier3?: boolean; skipLegendTag?: boolean; accentHex?: string }
  ): void {
    if (delta <= 0) return;
    const legendMatch = !opts?.skipLegendTag && isLegendTierTag(tag);
    const tier: 1 | 2 | 3 =
      opts?.forceTier3 || delta >= 350 || legendMatch
        ? 3
        : delta >= 100
          ? 2
          : 1;
    this.lastScoreBurst = {
      id: `burst_${++this.burstUid}`,
      delta,
      tier,
      tag,
      accentHex: opts?.accentHex ?? TIER_ACCENTS[tier],
      createdAtMs: Date.now(),
    };
    this.burstRemainingSec = SCORE_BURST_DURATION_SEC;
  }

  getTotalScore(): number {
    return this.combatScore + this.fluencyScore + this.aiContentScore;
  }

  getCombatScore(): number {
    return this.combatScore;
  }

  getFluencyScore(): number {
    return this.fluencyScore;
  }

  getAiContentScore(): number {
    return this.aiContentScore;
  }

  getSpeechCombo(): number {
    return this.speechCombo;
  }

  getComboMult(): number {
    return Math.min(2.0, 1 + this.speechCombo * 0.08);
  }

  getValidUtteranceCount(): number {
    return this.validUtteranceCount;
  }

  getAvgContentQuality(): number {
    if (this.contentEvalHistory.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.contentEvalHistory.length; i++) {
      sum += this.contentEvalHistory[i].totalQuality;
    }
    return Math.round(sum / this.contentEvalHistory.length);
  }

  getContentEvalHistory(): readonly ContentEvalResult[] {
    return this.contentEvalHistory;
  }

  /**
   * 0ms combat kill score scaled by stage/threat multiplier and active Fever.
   */
  recordKill(
    kind: MonsterId | string,
    opts?: { isElite?: boolean; isBoss?: boolean; stageMult?: number }
  ): number {
    const stageMult = Math.max(1, opts?.stageMult ?? 1);
    let base = getMonsterBaseScore(kind);
    if (opts?.isBoss) {
      base = Math.max(base, 800);
    } else if (opts?.isElite) {
      base = Math.max(base, 180);
    }
    const gained = Math.round(base * stageMult * this.getFeverMult());
    this.combatScore += gained;
    const tag = opts?.isBoss
      ? t(this.locale, 'engine.scoreBossKill')
      : opts?.isElite
        ? t(this.locale, 'engine.scoreEliteKill')
        : t(this.locale, 'engine.scoreKill');
    this.emitScoreBurst(gained, tag, { forceTier3: Boolean(opts?.isBoss) });
    return gained;
  }

  /**
   * 0ms defense break / boss shield break bonus.
   */
  recordDefenseBreak(stageMult = 1): number {
    const gained = Math.round(
      120 * Math.max(1, stageMult) * this.getFeverMult()
    );
    this.combatScore += gained;
    this.emitScoreBurst(gained, t(this.locale, 'engine.scoreGuardBreak'), {
      skipLegendTag: true,
    });
    return gained;
  }

  /**
   * 0ms instant language density score when STT returns a valid utterance (V1.1 §3.1 ②).
   * Fillers / invalid utterances yield 0 points.
   * Charges Speech Flow Fever (+0.18 normal, +0.28 crit) and auto-triggers 8.0s+ Fever at 1.0.
   */
  recordUtteranceDensity(
    density: DensityResult,
    opts?: { isCharged?: boolean; feverExtendSec?: number }
  ): number {
    if (!density.isValid || density.contentUnits.length <= 0) {
      return 0;
    }
    this.validUtteranceCount += 1;
    this.speechCombo += 1;
    this.silenceTimerSec = 0;

    let justTriggeredFever = false;
    if (!this.feverActive) {
      const gain = density.isCrit ? FEVER_CHARGE_CRIT : FEVER_CHARGE_NORMAL;
      this.feverCharge = Math.min(1, this.feverCharge + gain);
      if (this.feverCharge >= 1) {
        const extend = Math.max(
          0,
          opts?.feverExtendSec !== undefined
            ? opts.feverExtendSec
            : this.feverExtendSec
        );
        this.feverTotalSec = FEVER_BASE_DURATION_SEC + extend;
        this.feverRemainingSec = this.feverTotalSec;
        this.feverActive = true;
        this.feverCharge = 1;
        justTriggeredFever = true;
      }
    }

    const comboMult = this.getComboMult();
    const instantLangScore = Math.round(
      density.contentUnits.length *
        8 *
        (0.6 + 0.8 * density.noveltyRatio) *
        (density.isCrit ? 1.35 : 1.0) *
        (opts?.isCharged ? 1.25 : 1.0) *
        comboMult *
        this.getFeverMult()
    );

    this.fluencyScore += instantLangScore;
    const tag = justTriggeredFever
      ? t(this.locale, 'engine.scoreFlowFever')
      : density.isCrit
        ? t(this.locale, 'engine.scoreCrit')
        : t(this.locale, 'engine.scoreFlow');
    this.emitScoreBurst(instantLangScore, tag);
    return instantLangScore;
  }

  /**
   * Alias for recordUtteranceDensity for V1.3 instant utterance scoring ergonomics.
   */
  recordUtteranceInstant(
    density: DensityResult,
    opts?: { isCharged?: boolean; feverExtendSec?: number }
  ): number {
    return this.recordUtteranceDensity(density, opts);
  }

  /**
   * Async delayed AI / offline content valuation bonus (V1.1 §3.1 ③).
   * Emits a golden HUD popup and tiered score burst when aiBonus > 0.
   */
  applyAiContentEval(
    evalData: ContentEvalResult,
    mode: GameMode
  ): { bonus: number; popup: ScoreBonusPopupSnapshot | null } {
    this.contentEvalHistory.push(evalData);
    const rawBonus = computeAiContentBonus(evalData.totalQuality, mode);
    if (rawBonus <= 0) {
      return { bonus: 0, popup: null };
    }

    const bonus = Math.round(rawBonus * this.getFeverMult());
    this.aiContentScore += bonus;
    const tag = evalData.highlightTag || t(this.locale, 'engine.scoreContentBonus');
    const popup: ScoreBonusPopupSnapshot = {
      id: ++this.popupUid,
      points: bonus,
      tag,
      quality: evalData.totalQuality,
    };
    this.activePopup = popup;
    this.popupRemainingSec = BONUS_POPUP_DURATION_SEC;
    this.emitScoreBurst(bonus, tag, {
      forceTier3: evalData.totalQuality >= 92 || isLegendTierTag(tag),
    });
    return { bonus, popup };
  }

  /**
   * Debug / tutorial / special event helper to inject score directly with a visible popup & burst.
   */
  addBonusScore(
    points: number,
    tag?: string,
    opts?: { forceTier3?: boolean }
  ): number {
    const resolvedTag = tag ?? t(this.locale, 'engine.scoreBonus');
    const safe = Math.max(0, Math.round(points * this.getFeverMult()));
    if (safe <= 0) return 0;
    this.aiContentScore += safe;
    this.activePopup = {
      id: ++this.popupUid,
      points: safe,
      tag: resolvedTag,
      quality: 85,
    };
    this.popupRemainingSec = BONUS_POPUP_DURATION_SEC;
    this.emitScoreBurst(safe, resolvedTag, {
      forceTier3: Boolean(opts?.forceTier3) || isLegendTierTag(resolvedTag),
    });
    return safe;
  }

  getSnapshot(): ScoreSnapshot {
    return {
      totalScore: this.getTotalScore(),
      combatScore: this.combatScore,
      fluencyScore: this.fluencyScore,
      aiContentScore: this.aiContentScore,
      speechCombo: this.speechCombo,
      comboMult: Number(this.getComboMult().toFixed(2)),
      avgContentQuality: this.getAvgContentQuality(),
      validUtteranceCount: this.validUtteranceCount,
      recentBonusPopup: this.activePopup,
      lastScoreBurst: this.lastScoreBurst,
      fever: this.getFeverSnapshot(),
    };
  }
}
