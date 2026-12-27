import { isBossFloor } from '@/config/run';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  FreeDurationOption,
  GameMode,
  RunPhase,
} from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';

export interface RunDirectorStartOpts {
  mode: GameMode;
  topicId: string;
  topicTitle: string;
  freeDurationSec: FreeDurationOption;
  startFloor?: number;
}

export interface RunDirectorTickResult {
  phaseChanged: boolean;
  prevPhase: RunPhase;
  phase: RunPhase;
  enteredLayer?: number;
  startBoss?: boolean;
  triggerTimeUp?: boolean;
}

export type TimeUpAction = 'settle' | 'extend_2m' | 'unlimited';

const ZH_ORDINALS = [
  '',
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
] as const;

export class RunDirector {
  private _mode: GameMode = 'free';
  private _topicId = '';
  private _topicTitle = '';
  private _phase: RunPhase = 'LAYER_INTRO';
  private _floor = 1;
  private _freeDurationSec: FreeDurationOption = 300;
  private _remainingTimeSec: number | null = 300;
  private _pendingTimeUpAfterBoss = false;
  private phaseTimerSec: number = ENGINE_CONSTANTS.LAYER_INTRO_SEC;
  private pausedFromPhase: RunPhase | null = null;
  private timeUpAfterBossDefeat = false;

  get mode(): GameMode {
    return this._mode;
  }

  get topicId(): string {
    return this._topicId;
  }

  get topicTitle(): string {
    return this._topicTitle;
  }

  get phase(): RunPhase {
    return this._phase;
  }

  get floor(): number {
    return this._floor;
  }

  get freeDurationSec(): FreeDurationOption {
    return this._freeDurationSec;
  }

  get remainingTimeSec(): number | null {
    return this._remainingTimeSec;
  }

  get isFinalCountdown(): boolean {
    return (
      this._mode === 'free' &&
      this._remainingTimeSec !== null &&
      this._remainingTimeSec > 0 &&
      this._remainingTimeSec <= ENGINE_CONSTANTS.FINAL_COUNTDOWN_SEC
    );
  }

  get pendingTimeUpAfterBoss(): boolean {
    return this._pendingTimeUpAfterBoss;
  }

  startRun(opts: RunDirectorStartOpts): void {
    this._mode = opts.mode;
    this._topicId = opts.topicId;
    this._topicTitle = opts.topicTitle;
    this._freeDurationSec = opts.freeDurationSec;
    this._floor = Math.max(1, Math.floor(opts.startFloor ?? 1));
    this._phase = 'LAYER_INTRO';
    this.phaseTimerSec = ENGINE_CONSTANTS.LAYER_INTRO_SEC;
    this._remainingTimeSec =
      opts.mode === 'free' && opts.freeDurationSec > 0
        ? opts.freeDurationSec
        : null;
    this._pendingTimeUpAfterBoss = false;
    this.pausedFromPhase = null;
    this.timeUpAfterBossDefeat = false;
  }

  update(
    rawDt: number,
    effectiveDt: number,
    _vineProgress: number
  ): RunDirectorTickResult {
    const prevPhase = this._phase;
    const safeRawDt = Math.max(0, rawDt);
    const safeEffectiveDt = Math.max(0, effectiveDt);
    void _vineProgress;

    if (this._phase === 'LAYER_INTRO') {
      this.phaseTimerSec -= safeRawDt;
      if (this.phaseTimerSec <= 0) {
        this.phaseTimerSec = 0;
        if (isBossFloor(this._mode, this._floor)) {
          this._phase = 'BOSS';
          return {
            phaseChanged: true,
            prevPhase,
            phase: 'BOSS',
            startBoss: true,
          };
        }
        this._phase = 'COMBAT';
        return {
          phaseChanged: true,
          prevPhase,
          phase: 'COMBAT',
        };
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'COMBAT') {
      // Free mode countdown ONLY decrements during COMBAT (v3 §3.4)
      if (this._mode === 'free' && this._remainingTimeSec !== null) {
        this._remainingTimeSec = Math.max(
          0,
          this._remainingTimeSec - safeEffectiveDt
        );
        if (this._remainingTimeSec <= 0) {
          this._phase = 'TIME_UP';
          this.timeUpAfterBossDefeat = false;
          return {
            phaseChanged: true,
            prevPhase,
            phase: 'TIME_UP',
            triggerTimeUp: true,
          };
        }
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'BOSS') {
      // Timer is paused during Guardian / Boss battles; if already at 0, defer TIME_UP until Guardian is defeated
      if (
        this._mode === 'free' &&
        this._remainingTimeSec !== null &&
        this._remainingTimeSec <= 0
      ) {
        this._pendingTimeUpAfterBoss = true;
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'VINE_READY') {
      this.phaseTimerSec -= safeRawDt;
      if (this.phaseTimerSec <= 0) {
        this._phase = 'CLIMB';
        this.phaseTimerSec = ENGINE_CONSTANTS.CLIMB_CUTSCENE_SEC;
        return {
          phaseChanged: true,
          prevPhase,
          phase: 'CLIMB',
        };
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'CLIMB') {
      this.phaseTimerSec -= safeRawDt;
      if (this.phaseTimerSec <= 0) {
        this._floor += 1;
        this._phase = 'UPGRADE_PICK';
        this.phaseTimerSec = 0;
        return {
          phaseChanged: true,
          prevPhase,
          phase: 'UPGRADE_PICK',
          enteredLayer: this._floor,
        };
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    return { phaseChanged: false, prevPhase, phase: this._phase };
  }

  /**
   * Marks the Free-mode timer as expired (e.g., if time reaches 0 during BOSS,
   * defers TIME_UP until the Guardian is defeated).
   */
  expireTimer(): void {
    if (this._mode !== 'free' || this._remainingTimeSec === null) return;
    this._remainingTimeSec = 0;
    if (this._phase === 'BOSS') {
      this._pendingTimeUpAfterBoss = true;
    } else if (this._phase === 'COMBAT') {
      this._phase = 'TIME_UP';
      this.timeUpAfterBossDefeat = false;
    }
  }

  notifyVineFilled(): void {
    if (this._phase !== 'COMBAT') return;
    this._phase = 'VINE_READY';
    this.phaseTimerSec = ENGINE_CONSTANTS.VINE_READY_BLOOM_SEC;
  }

  notifyBossDefeated(): void {
    if (this._phase !== 'BOSS') return;
    if (this._mode === 'topic') {
      this._phase = 'VICTORY';
      return;
    }

    if (
      this._pendingTimeUpAfterBoss ||
      (this._remainingTimeSec !== null && this._remainingTimeSec <= 0)
    ) {
      this._pendingTimeUpAfterBoss = false;
      this.timeUpAfterBossDefeat = true;
      this._phase = 'TIME_UP';
    } else {
      this._phase = 'VINE_READY';
      this.phaseTimerSec = ENGINE_CONSTANTS.VINE_READY_BLOOM_SEC;
    }
  }

  notifyHeroDied(): void {
    if (this._phase === 'VICTORY' || this._phase === 'DEATH') return;
    this.pausedFromPhase = null;
    this._phase = 'DEATH';
  }

  completeUpgradePick(): void {
    if (this._phase !== 'UPGRADE_PICK') return;
    this._phase = 'LAYER_INTRO';
    this.phaseTimerSec = ENGINE_CONSTANTS.LAYER_INTRO_SEC;
  }

  chooseTimeUpAction(action: TimeUpAction): void {
    if (this._phase !== 'TIME_UP') return;

    if (action === 'settle') {
      this.timeUpAfterBossDefeat = false;
      this._phase = 'VICTORY';
      return;
    }

    if (action === 'extend_2m') {
      this._remainingTimeSec =
        (this._remainingTimeSec ?? 0) + ENGINE_CONSTANTS.FREE_EXTEND_SEC;
      this._pendingTimeUpAfterBoss = false;
    } else {
      this._remainingTimeSec = null;
      this._freeDurationSec = 0;
      this._pendingTimeUpAfterBoss = false;
    }

    if (this.timeUpAfterBossDefeat) {
      this.timeUpAfterBossDefeat = false;
      this._phase = 'VINE_READY';
      this.phaseTimerSec = ENGINE_CONSTANTS.VINE_READY_BLOOM_SEC;
    } else {
      this._phase = 'COMBAT';
    }
  }

  matchTimeUpVoice(text: string, locale: LocaleCode): TimeUpAction | null {
    const normalized = text.trim().toLowerCase();
    if (!normalized) return null;

    const matchZh = (): TimeUpAction | null => {
      if (/(不限时|说到尽兴|尽兴|无限制|无限|第三|选三|三号|第3|选3)/.test(normalized)) {
        return 'unlimited';
      }
      if (/(继续|再来|加时|再说|两分钟|2分钟|第二|选二|二号|第2|选2)/.test(normalized)) {
        return 'extend_2m';
      }
      if (/(结算|结束|下树|不玩了|完成|第一|选一|一号|第1|选1)/.test(normalized)) {
        return 'settle';
      }
      const compact = normalized.replace(
        /[\s,.;:!?，。！？、~～"'“”‘’()（）]/g,
        ''
      );
      if (compact === '一' || compact === '1') return 'settle';
      if (compact === '二' || compact === '2') return 'extend_2m';
      if (compact === '三' || compact === '3') return 'unlimited';
      return null;
    };

    const matchEn = (): TimeUpAction | null => {
      if (/\b(unlimited|no\s*limit|endless|infinite|third|three|3rd|3)\b/i.test(normalized)) {
        return 'unlimited';
      }
      if (/\b(more|continue|extend|two\s*more|2\s*more|second|two|2nd|2)\b/i.test(normalized)) {
        return 'extend_2m';
      }
      if (/\b(settle|end|finish|done|stop|first|one|1st|1)\b/i.test(normalized)) {
        return 'settle';
      }
      return null;
    };

    if (locale === 'en-US') {
      return matchEn() ?? matchZh();
    }
    return matchZh() ?? matchEn();
  }

  togglePause(): void {
    if (this._phase === 'PAUSED') {
      this._phase = this.pausedFromPhase ?? 'COMBAT';
      this.pausedFromPhase = null;
      return;
    }

    if (
      this._phase === 'COMBAT' ||
      this._phase === 'BOSS' ||
      this._phase === 'LAYER_INTRO'
    ) {
      this.pausedFromPhase = this._phase;
      this._phase = 'PAUSED';
    }
  }

  settleNow(): void {
    if (this._phase === 'VICTORY' || this._phase === 'DEATH') return;
    this.pausedFromPhase = null;
    this.timeUpAfterBossDefeat = false;
    this._phase = 'VICTORY';
  }

  jumpToFloor(floor: number): void {
    this._floor = Math.max(1, Math.floor(floor));
    this._phase = 'LAYER_INTRO';
    this.phaseTimerSec = ENGINE_CONSTANTS.LAYER_INTRO_SEC;
    this.pausedFromPhase = null;
    this.timeUpAfterBossDefeat = false;
  }

  getAltitudeMeters(vineProgress: number): number {
    const clamped = Math.max(0, Math.min(1, vineProgress));
    return (
      (this._floor - 1) * ENGINE_CONSTANTS.ALTITUDE_PER_LAYER_M +
      Math.round(clamped * ENGINE_CONSTANTS.ALTITUDE_PER_LAYER_M)
    );
  }

  getLayerTitle(floor: number, layerName: string): string {
    const f = Math.max(1, Math.floor(floor));
    const ordinal = f <= 10 ? ZH_ORDINALS[f] : String(f);
    const cleanedName = layerName.replace(/^L\d+\+?\s*·\s*/i, '').trim();
    return cleanedName ? `第${ordinal}层 · ${cleanedName}` : `第${ordinal}层`;
  }
}
