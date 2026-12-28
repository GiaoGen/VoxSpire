import {
  computeAiContentBonus,
  getMonsterBaseScore,
} from '@/config/progression';
import type { ContentEvalResult } from '@/combat-math/contentValue';
import type {
  DensityResult,
  GameMode,
  MonsterId,
  ScoreBonusPopupSnapshot,
} from '@/game/core/types';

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
}

const SPEECH_COMBO_TIMEOUT_SEC = 12.0;
const BONUS_POPUP_DURATION_SEC = 2.4;

/**
 * V1.1 Real-time weighted scoring system:
 * totalScore = combatScore (0ms kills/breaks/boss)
 *            + fluencyScore (0ms instant language density score)
 *            + aiContentScore (async delayed AI / offline content valuation bonus)
 */
export class ScoreSystem {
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
  }

  update(effectiveDt: number, rawDt: number): void {
    const safeEff = Math.max(0, effectiveDt);
    const safeRaw = Math.max(0, rawDt);

    if (this.speechCombo > 0) {
      this.silenceTimerSec += safeEff;
      if (this.silenceTimerSec >= SPEECH_COMBO_TIMEOUT_SEC) {
        this.speechCombo = 0;
        this.silenceTimerSec = 0;
      }
    }

    if (this.popupRemainingSec > 0) {
      this.popupRemainingSec = Math.max(0, this.popupRemainingSec - safeRaw);
      if (this.popupRemainingSec <= 0) {
        this.activePopup = null;
      }
    }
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
   * 0ms combat kill score scaled by stage/threat multiplier.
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
    const gained = Math.round(base * stageMult);
    this.combatScore += gained;
    return gained;
  }

  /**
   * 0ms defense break / boss shield break bonus.
   */
  recordDefenseBreak(stageMult = 1): number {
    const gained = Math.round(120 * Math.max(1, stageMult));
    this.combatScore += gained;
    return gained;
  }

  /**
   * 0ms instant language density score when STT returns a valid utterance (V1.1 §3.1 ②).
   * Fillers / invalid utterances yield 0 points.
   */
  recordUtteranceDensity(
    density: DensityResult,
    opts?: { isCharged?: boolean }
  ): number {
    if (!density.isValid || density.contentUnits.length <= 0) {
      return 0;
    }
    this.validUtteranceCount += 1;
    this.speechCombo += 1;
    this.silenceTimerSec = 0;

    const comboMult = this.getComboMult();
    const instantLangScore = Math.round(
      density.contentUnits.length *
        8 *
        (0.6 + 0.8 * density.noveltyRatio) *
        (density.isCrit ? 1.35 : 1.0) *
        (opts?.isCharged ? 1.25 : 1.0) *
        comboMult
    );

    this.fluencyScore += instantLangScore;
    return instantLangScore;
  }

  /**
   * Async delayed AI / offline content valuation bonus (V1.1 §3.1 ③).
   * Emits a golden HUD popup when aiBonus > 0.
   */
  applyAiContentEval(
    evalData: ContentEvalResult,
    mode: GameMode
  ): { bonus: number; popup: ScoreBonusPopupSnapshot | null } {
    this.contentEvalHistory.push(evalData);
    const bonus = computeAiContentBonus(evalData.totalQuality, mode);
    if (bonus <= 0) {
      return { bonus: 0, popup: null };
    }

    this.aiContentScore += bonus;
    const popup: ScoreBonusPopupSnapshot = {
      id: ++this.popupUid,
      points: bonus,
      tag: evalData.highlightTag || '内容加分',
      quality: evalData.totalQuality,
    };
    this.activePopup = popup;
    this.popupRemainingSec = BONUS_POPUP_DURATION_SEC;
    return { bonus, popup };
  }

  /**
   * Debug / tutorial helper to inject score directly with a visible popup.
   */
  addBonusScore(points: number, tag = '奖励分'): number {
    const safe = Math.max(0, Math.round(points));
    if (safe <= 0) return 0;
    this.aiContentScore += safe;
    this.activePopup = {
      id: ++this.popupUid,
      points: safe,
      tag,
      quality: 85,
    };
    this.popupRemainingSec = BONUS_POPUP_DURATION_SEC;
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
    };
  }
}
