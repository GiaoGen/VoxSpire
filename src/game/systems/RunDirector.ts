import {
  computeWaveScaling,
  getDifficultyPreset,
  TOPIC_TOTAL_WAVES,
} from '@/config/difficulty';
import { getLayerConfigForFloor, getLayerName } from '@/config/layers';
import {
  computeEndlessScaling,
  ENDLESS_BOSS_SCORE_INTERVAL,
  ENDLESS_SHOP_MIN_COOLDOWN_SEC,
  ENDLESS_WAVE_DURATION_SEC,
  ENDLESS_WAVE_MIN_KILLS,
  getNextEndlessSupplyScore,
  getPreviousTopicTargetScore,
  getTopicFloorRule,
} from '@/config/progression';
import { isBossFloor } from '@/config/run';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  DifficultyId,
  FreeDurationOption,
  GameMode,
  HeroId,
  PortraitTransitionSnapshot,
  RunPhase,
} from '@/game/core/types';
import { pickL } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';

export interface RunDirectorStartOpts {
  mode: GameMode;
  topicId: string;
  topicTitle: string;
  freeDurationSec: FreeDurationOption;
  difficulty?: DifficultyId;
  mapId?: string;
  startFloor?: number;
  heroId?: HeroId;
}

export interface RunDirectorTickResult {
  phaseChanged: boolean;
  prevPhase: RunPhase;
  phase: RunPhase;
  enteredLayer?: number;
  startBoss?: boolean;
  spawnEndlessBoss?: boolean;
  startWaveRest?: boolean;
  completedWave?: number;
  nextWave?: number;
  startNextWave?: boolean;
  openShop?: boolean;
  shopReason?: 'wave_supply' | 'mid_floor' | 'next_floor';
  triggerStageClear?: boolean;
  startPortraitTransition?: boolean;
  triggerTimeUp?: boolean;
  justBecameShaken?: boolean;
}

export type TimeUpAction = 'settle' | 'extend_2m' | 'unlimited';

const FLOOR_THEME_COLORS: Readonly<Record<number, string>> = {
  1: '#1E3A2A',
  2: '#2C5234',
  3: '#C2973F',
  4: '#34506A',
};

/**
 * V1.1 Dual-Mode RunDirector state machine (no vines, no climbing):
 * - Endless ('free'): single fixed arena (default L3 Canopy), score-driven waves,
 *   threat level, supply shop popups, and 2500-pt Boss Phantom events.
 * - Topic ('topic'): 4 strict floors (L1-L4) requiring BOTH target score AND
 *   all topic elites defeated -> STAGE_CLEAR (0.7s) -> PORTRAIT_TRANSITION (2.0s,
 *   skippable after 0.6s) -> SHOP_OPEN -> LAYER_INTRO (1.2s) -> COMBAT/BOSS.
 */
export class RunDirector {
  private _mode: GameMode = 'free';
  private _difficulty: DifficultyId = 'standard';
  private _topicId = '';
  private _topicTitle = '';
  private _heroId: HeroId = 'acorn_knight';
  private _phase: RunPhase = 'RUN_INTRO';
  private _floor = 3;
  private _freeDurationSec: FreeDurationOption = 0;
  private _remainingTimeSec: number | null = null;
  private _pendingTimeUpAfterBoss = false;

  // V1.2 wave rest intermission timer
  private restRemainingSec = 0;
  private restTotalSec = 26;
  private useWaveIntermissionMode = false;

  private phaseTimerSec: number = ENGINE_CONSTANTS.RUN_INTRO_SEC;
  private phaseElapsedSec = 0;
  private pausedFromPhase: RunPhase | null = null;

  // Endless wave & supply pacing
  private _wave = 1;
  private _threatLevel = 1;
  private waveElapsedSec = 0;
  private waveKills = 0;
  private shopCooldownSec = 0;
  private nextSupplyScore = getNextEndlessSupplyScore(0);
  private prevSupplyScore = 0;
  private nextBossScore = ENDLESS_BOSS_SCORE_INTERVAL;
  private endlessBossActive = false;

  // Topic floor strict progression & mid-floor shop
  private _elitesTotal = 0;
  private _elitesDefeated = 0;
  private _elitesShaken = false;
  private floorStallSec = 0;
  private midFloorShopDone = false;
  private pendingFloorAdvance = false;
  private portraitQuoteIndex = 0;
  private lastKnownScore = 0;

  get mode(): GameMode {
    return this._mode;
  }

  get difficulty(): DifficultyId {
    return this._difficulty;
  }

  get totalWaves(): number | null {
    return this._mode === 'topic' ? TOPIC_TOTAL_WAVES : null;
  }

  get waveRestRemainingSec(): number {
    return this.restRemainingSec;
  }

  get waveRestTotalSec(): number {
    return this.restTotalSec;
  }

  setWaveIntermissionMode(enabled: boolean): void {
    this.useWaveIntermissionMode = enabled;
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

  get wave(): number {
    return this._wave;
  }

  get threatLevel(): number {
    return this._threatLevel;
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

  get elitesTotal(): number {
    return this._elitesTotal;
  }

  get elitesDefeated(): number {
    return this._elitesDefeated;
  }

  get elitesRemaining(): number {
    return Math.max(0, this._elitesTotal - this._elitesDefeated);
  }

  get isElitesShaken(): boolean {
    return this._elitesShaken;
  }

  getTargetFloorScore(): number {
    if (this._mode === 'free') {
      return this.nextSupplyScore;
    }
    return getTopicFloorRule(this._floor).targetScore;
  }

  getFloorStartScore(): number {
    if (this._mode === 'free') {
      return this.prevSupplyScore;
    }
    return getPreviousTopicTargetScore(this._floor);
  }

  getNextSupplyScore(): number {
    return this.nextSupplyScore;
  }

  getSupplyProgress(currentScore: number): number {
    if (this._mode === 'free') {
      const span = Math.max(1, this.nextSupplyScore - this.prevSupplyScore);
      const scoreProg = Math.max(0, Math.min(1, (currentScore - this.prevSupplyScore) / span));
      const timeProg = Math.max(0, Math.min(1, this.waveElapsedSec / ENDLESS_WAVE_DURATION_SEC));
      return Math.max(scoreProg, timeProg);
    }
    const start = this.getFloorStartScore();
    const target = this.getTargetFloorScore();
    const span = Math.max(1, target - start);
    return Math.max(0, Math.min(1, (currentScore - start) / span));
  }

  setHeroId(heroId: HeroId): void {
    this._heroId = heroId;
  }

  startRun(opts: RunDirectorStartOpts): void {
    this._mode = opts.mode;
    this._difficulty = opts.difficulty ?? 'standard';
    this._topicId = opts.topicId;
    this._topicTitle = opts.topicTitle;
    if (opts.heroId) {
      this._heroId = opts.heroId;
    }
    this._freeDurationSec = opts.mode === 'free' ? opts.freeDurationSec : 0;
    // Single-arena wave mode defaults to L3 Canopy unless explicit startFloor given
    this._floor =
      opts.startFloor !== undefined
        ? Math.max(1, Math.min(4, Math.floor(opts.startFloor)))
        : opts.mode === 'free'
          ? 3
          : 1;

    this._phase = 'RUN_INTRO';
    this.phaseTimerSec = ENGINE_CONSTANTS.RUN_INTRO_SEC;
    this.phaseElapsedSec = 0;
    this._remainingTimeSec =
      opts.mode === 'free' && opts.freeDurationSec > 0
        ? opts.freeDurationSec
        : null;
    this._pendingTimeUpAfterBoss = false;
    this.pausedFromPhase = null;
    this.restRemainingSec = 0;
    this.restTotalSec = getDifficultyPreset(this._difficulty).restDurationSec;

    // Reset endless trackers
    this._wave = 1;
    this._threatLevel = 1;
    this.waveElapsedSec = 0;
    this.waveKills = 0;
    this.shopCooldownSec = 0;
    this.prevSupplyScore = 0;
    this.nextSupplyScore = getNextEndlessSupplyScore(0);
    this.nextBossScore = ENDLESS_BOSS_SCORE_INTERVAL;
    this.endlessBossActive = false;

    // Reset topic floor trackers
    this.configureTopicFloorState(this._floor);
    this.pendingFloorAdvance = false;
    this.lastKnownScore = 0;
  }

  private configureTopicFloorState(floor: number): void {
    const rule = getTopicFloorRule(floor);
    this._elitesTotal = this._mode === 'topic' ? rule.elitesRequired : 0;
    this._elitesDefeated = 0;
    this._elitesShaken = false;
    this.floorStallSec = 0;
    this.midFloorShopDone = false;
  }

  recordMonsterKill(isTopicElite: boolean): void {
    if (this._phase !== 'COMBAT' && this._phase !== 'BOSS') return;
    if (this._mode === 'free') {
      this.waveKills += 1;
    } else if (isTopicElite && this._elitesDefeated < this._elitesTotal) {
      this._elitesDefeated += 1;
    }
  }

  update(
    rawDt: number,
    effectiveDt: number,
    currentScore = 0
  ): RunDirectorTickResult {
    const prevPhase = this._phase;
    const safeRawDt = Math.max(0, rawDt);
    const safeEffectiveDt = Math.max(0, effectiveDt);
    const safeScore = Math.max(0, Math.floor(currentScore));
    this.lastKnownScore = safeScore;

    if (this._mode === 'free') {
      this._threatLevel = computeEndlessScaling(safeScore, this._wave).threat;
    }

    if (this._phase === 'RUN_INTRO') {
      this.phaseElapsedSec += safeRawDt;
      this.phaseTimerSec -= safeRawDt;
      if (this.phaseTimerSec <= 0) {
        this.phaseTimerSec = 0;
        const bossNow = this.useWaveIntermissionMode
          ? computeWaveScaling(this._wave, this._difficulty, this._mode)
              .isBossWave
          : isBossFloor(this._mode, this._floor);
        if (bossNow) {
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

    if (this._phase === 'WAVE_REST') {
      this.phaseElapsedSec += safeRawDt;
      this.restRemainingSec = Math.max(0, this.restRemainingSec - safeRawDt);
      if (this.restRemainingSec <= 0) {
        return this.finishWaveRest();
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'LAYER_INTRO') {
      this.phaseElapsedSec += safeRawDt;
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

    if (this._phase === 'STAGE_CLEAR') {
      this.phaseElapsedSec += safeRawDt;
      this.phaseTimerSec -= safeRawDt;
      if (this.phaseTimerSec <= 0) {
        this._phase = 'PORTRAIT_TRANSITION';
        this.phaseTimerSec = ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC;
        this.phaseElapsedSec = 0;
        this.portraitQuoteIndex = (this.portraitQuoteIndex + 1) % 4;
        return {
          phaseChanged: true,
          prevPhase,
          phase: 'PORTRAIT_TRANSITION',
          startPortraitTransition: true,
        };
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'PORTRAIT_TRANSITION') {
      this.phaseElapsedSec += safeRawDt;
      this.phaseTimerSec -= safeRawDt;
      if (this.phaseTimerSec <= 0) {
        return this.finishPortraitTransition(prevPhase);
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    if (this._phase === 'COMBAT') {
      // Optional timed countdown for Endless mode
      if (this._mode === 'free' && this._remainingTimeSec !== null) {
        this._remainingTimeSec = Math.max(
          0,
          this._remainingTimeSec - safeEffectiveDt
        );
        if (this._remainingTimeSec <= 0) {
          this._phase = 'TIME_UP';
          return {
            phaseChanged: true,
            prevPhase,
            phase: 'TIME_UP',
            triggerTimeUp: true,
          };
        }
      }

      // V1.2 Wave-intermission mode: GameEngine signals wave completion via completeCurrentWave()
      if (this.useWaveIntermissionMode) {
        this.waveElapsedSec += safeEffectiveDt;
        this._threatLevel = this._wave;
        return { phaseChanged: false, prevPhase, phase: this._phase };
      }

      if (this._mode === 'free') {
        this.waveElapsedSec += safeEffectiveDt;
        if (this.shopCooldownSec > 0) {
          this.shopCooldownSec = Math.max(0, this.shopCooldownSec - safeEffectiveDt);
        }

        // Endless Boss Phantom event every 2,500 score!
        if (!this.endlessBossActive && safeScore >= this.nextBossScore) {
          this.endlessBossActive = true;
          this.nextBossScore += ENDLESS_BOSS_SCORE_INTERVAL;
          this._phase = 'BOSS';
          return {
            phaseChanged: true,
            prevPhase,
            phase: 'BOSS',
            startBoss: true,
            spawnEndlessBoss: true,
          };
        }

        // Endless supply shop trigger: (45s & >=8 kills) OR crossed supply score milestone, with 20s cooldown
        const reachedByTime =
          this.waveElapsedSec >= ENDLESS_WAVE_DURATION_SEC &&
          this.waveKills >= ENDLESS_WAVE_MIN_KILLS;
        const reachedByScore = safeScore >= this.nextSupplyScore;

        if (this.shopCooldownSec <= 0 && (reachedByTime || reachedByScore)) {
          this._wave += 1;
          this.waveElapsedSec = 0;
          this.waveKills = 0;
          this.shopCooldownSec = ENDLESS_SHOP_MIN_COOLDOWN_SEC;
          this.prevSupplyScore = safeScore;
          this.nextSupplyScore = getNextEndlessSupplyScore(safeScore);
          this.pendingFloorAdvance = false;
          this._phase = 'SHOP_OPEN';
          return {
            phaseChanged: true,
            prevPhase,
            phase: 'SHOP_OPEN',
            openShop: true,
            shopReason: 'wave_supply',
          };
        }

        return { phaseChanged: false, prevPhase, phase: this._phase };
      }

      // Topic mode: strict floor score + all elites cleared
      const rule = getTopicFloorRule(this._floor);
      let justBecameShaken = false;
      if (this._elitesDefeated < this._elitesTotal && !this._elitesShaken) {
        this.floorStallSec += safeEffectiveDt;
        if (this.floorStallSec >= ENGINE_CONSTANTS.TOPIC_ELITE_STALL_SEC) {
          this._elitesShaken = true;
          justBecameShaken = true;
        }
      }

      // Check strict floor clear FIRST (floors 1..3)
      if (
        this._floor < 4 &&
        safeScore >= rule.targetScore &&
        this._elitesDefeated >= this._elitesTotal
      ) {
        this._phase = 'STAGE_CLEAR';
        this.phaseTimerSec = ENGINE_CONSTANTS.STAGE_CLEAR_SEC;
        this.phaseElapsedSec = 0;
        return {
          phaseChanged: true,
          prevPhase,
          phase: 'STAGE_CLEAR',
          triggerStageClear: true,
          justBecameShaken,
        };
      }

      // Mid-floor supply shop at 50% of this floor's score delta (floors 1..3)
      if (!this.midFloorShopDone && this._floor < 4) {
        const floorStart = getPreviousTopicTargetScore(this._floor);
        const midTarget = floorStart + (rule.targetScore - floorStart) * 0.5;
        if (safeScore >= midTarget) {
          this.midFloorShopDone = true;
          this.pendingFloorAdvance = false;
          this._phase = 'SHOP_OPEN';
          return {
            phaseChanged: true,
            prevPhase,
            phase: 'SHOP_OPEN',
            openShop: true,
            shopReason: 'mid_floor',
            justBecameShaken,
          };
        }
      }

      return {
        phaseChanged: false,
        prevPhase,
        phase: this._phase,
        justBecameShaken,
      };
    }

    if (this._phase === 'BOSS') {
      if (
        this._mode === 'free' &&
        this._remainingTimeSec !== null &&
        this._remainingTimeSec <= 0
      ) {
        this._pendingTimeUpAfterBoss = true;
      }
      return { phaseChanged: false, prevPhase, phase: this._phase };
    }

    return { phaseChanged: false, prevPhase, phase: this._phase };
  }

  private finishPortraitTransition(prevPhase: RunPhase): RunDirectorTickResult {
    this._floor = Math.min(4, this._floor + 1);
    this.configureTopicFloorState(this._floor);
    this.pendingFloorAdvance = true;
    this._phase = 'SHOP_OPEN';
    this.phaseTimerSec = 0;
    this.phaseElapsedSec = 0;
    return {
      phaseChanged: true,
      prevPhase,
      phase: 'SHOP_OPEN',
      enteredLayer: this._floor,
      openShop: true,
      shopReason: 'next_floor',
    };
  }

  /**
   * Skips the remaining portrait cut-in animation once 0.6s has elapsed.
   */
  skipPortraitTransition(): RunDirectorTickResult | null {
    if (this._phase !== 'PORTRAIT_TRANSITION') return null;
    if (this.phaseElapsedSec < ENGINE_CONSTANTS.PORTRAIT_SKIP_UNLOCK_SEC) {
      return null;
    }
    return this.finishPortraitTransition('PORTRAIT_TRANSITION');
  }

  getPortraitTransitionSnapshot(
    heroLevel = 1,
    locale: LocaleCode = 'en-US'
  ): PortraitTransitionSnapshot | null {
    if (this._phase !== 'PORTRAIT_TRANSITION') return null;
    const toFloor = Math.min(4, this._floor + 1);
    const nextLayer = getLayerConfigForFloor(toFloor);
    return {
      heroId: this._heroId,
      fromFloor: this._floor,
      toFloor,
      nextLayerId: nextLayer.id,
      nextLayerName: getLayerName(nextLayer, locale),
      themeHex: FLOOR_THEME_COLORS[toFloor] ?? '#2C5234',
      quoteIndex: this.portraitQuoteIndex,
      elapsedSec: this.phaseElapsedSec,
      durationSec: ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC,
      canSkip: this.phaseElapsedSec >= ENGINE_CONSTANTS.PORTRAIT_SKIP_UNLOCK_SEC,
      score: this.lastKnownScore,
      heroLevel,
    };
  }

  expireTimer(): void {
    if (this._mode !== 'free' || this._remainingTimeSec === null) return;
    this._remainingTimeSec = 0;
    if (this._phase === 'BOSS') {
      this._pendingTimeUpAfterBoss = true;
    } else if (this._phase === 'COMBAT') {
      this._phase = 'TIME_UP';
    }
  }

  /**
   * V1.2 Roguelite Continuous Wave Advance: seamlessly rolls into the next
   * mini-wave WITHOUT pausing combat (used for Waves 1->2 and 2->3 in every
   * 3-wave ~2.5-3 min combat stretch).
   */
  advanceContinuousWave(): RunDirectorTickResult {
    const prevPhase = this._phase;
    this._wave += 1;
    this._threatLevel = this._wave;
    this.waveElapsedSec = 0;
    this.waveKills = 0;
    this.phaseElapsedSec = 0;

    const scaling = computeWaveScaling(
      this._wave,
      this._difficulty,
      this._mode
    );
    if (scaling.isBossWave) {
      this._phase = 'BOSS';
      return {
        phaseChanged: prevPhase !== 'BOSS',
        prevPhase,
        phase: 'BOSS',
        startNextWave: true,
        startBoss: true,
        nextWave: this._wave,
      };
    }

    this._phase = 'COMBAT';
    return {
      phaseChanged: prevPhase !== 'COMBAT',
      prevPhase,
      phase: 'COMBAT',
      startNextWave: true,
      nextWave: this._wave,
    };
  }

  /**
   * V1.2: Ends the current 3-wave combat stretch and enters WAVE_REST breather
   * (random map chest -> zoom-in celebration -> brief status preview -> red center countdown).
   */
  completeCurrentWave(): RunDirectorTickResult {
    const prevPhase = this._phase;
    const completedWave = this._wave;
    const nextWave = completedWave + 1;
    const diff = getDifficultyPreset(this._difficulty);
    this.restTotalSec = diff.restDurationSec;
    this.restRemainingSec = diff.restDurationSec;
    this.phaseElapsedSec = 0;
    this.waveElapsedSec = 0;
    this.waveKills = 0;
    this._phase = 'WAVE_REST';
    return {
      phaseChanged: true,
      prevPhase,
      phase: 'WAVE_REST',
      startWaveRest: true,
      completedWave,
      nextWave,
    };
  }

  /**
   * V1.3: Counts down the REBUTTAL_PREP timer inside WAVE_REST without automatically
   * leaving WAVE_REST so GameEngine can transition cleanly into BLACKSMITH_SHOP.
   */
  tickWaveRestPrep(rawDt: number): { expired: boolean; remainingSec: number } {
    if (this._phase !== 'WAVE_REST') {
      return { expired: false, remainingSec: 0 };
    }
    const safeRawDt = Math.max(0, rawDt);
    this.phaseElapsedSec += safeRawDt;
    this.restRemainingSec = Math.max(0, this.restRemainingSec - safeRawDt);
    return {
      expired: this.restRemainingSec <= 0,
      remainingSec: this.restRemainingSec,
    };
  }

  /**
   * V1.2: Finishes WAVE_REST (either naturally or when player skips) and starts next wave.
   */
  finishWaveRest(): RunDirectorTickResult {
    const prevPhase = this._phase;
    this._wave += 1;
    this._threatLevel = this._wave;
    this.waveElapsedSec = 0;
    this.waveKills = 0;
    this.restRemainingSec = 0;
    this.phaseElapsedSec = 0;

    const scaling = computeWaveScaling(
      this._wave,
      this._difficulty,
      this._mode
    );
    if (scaling.isBossWave) {
      this._phase = 'BOSS';
      return {
        phaseChanged: true,
        prevPhase,
        phase: 'BOSS',
        startNextWave: true,
        startBoss: true,
        nextWave: this._wave,
      };
    }

    this._phase = 'COMBAT';
    return {
      phaseChanged: true,
      prevPhase,
      phase: 'COMBAT',
      startNextWave: true,
      nextWave: this._wave,
    };
  }

  notifyBossDefeated(): void {
    if (this._phase !== 'BOSS') return;
    if (this._mode === 'topic') {
      this._phase = 'VICTORY';
      return;
    }

    // Endless mode Boss defeated -> TIME_UP if timer expired, else WAVE_REST (V1.2) or SHOP_OPEN (legacy)
    this.endlessBossActive = false;
    if (
      this._pendingTimeUpAfterBoss ||
      (this._remainingTimeSec !== null && this._remainingTimeSec <= 0)
    ) {
      this._pendingTimeUpAfterBoss = false;
      this._phase = 'TIME_UP';
    } else if (this.useWaveIntermissionMode) {
      this.completeCurrentWave();
    } else {
      this._wave += 1;
      this.waveElapsedSec = 0;
      this.waveKills = 0;
      this.shopCooldownSec = ENDLESS_SHOP_MIN_COOLDOWN_SEC;
      this.pendingFloorAdvance = false;
      this._phase = 'SHOP_OPEN';
    }
  }

  notifyHeroDied(): void {
    if (this._phase === 'VICTORY' || this._phase === 'DEATH') return;
    this.pausedFromPhase = null;
    this._phase = 'DEATH';
  }

  openDebugShop(): boolean {
    if (this._phase !== 'COMBAT' && this._phase !== 'BOSS') return false;
    this.pendingFloorAdvance = false;
    this._phase = 'SHOP_OPEN';
    return true;
  }

  completeShopClose(): void {
    if (this._phase !== 'SHOP_OPEN') return;
    if (this.pendingFloorAdvance) {
      this.pendingFloorAdvance = false;
      this._phase = 'LAYER_INTRO';
      this.phaseTimerSec = ENGINE_CONSTANTS.LAYER_INTRO_SEC;
      this.phaseElapsedSec = 0;
    } else {
      this._phase = 'COMBAT';
    }
  }

  chooseTimeUpAction(action: TimeUpAction): void {
    if (this._phase !== 'TIME_UP') return;

    if (action === 'settle') {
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
    this._phase = 'COMBAT';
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
      if (/^(?:一|1)$/.test(compact)) return 'settle';
      if (/^(?:二|2)$/.test(compact)) return 'extend_2m';
      if (/^(?:三|3)$/.test(compact)) return 'unlimited';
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
      this._phase === 'WAVE_REST' ||
      this._phase === 'LAYER_INTRO' ||
      this._phase === 'RUN_INTRO'
    ) {
      this.pausedFromPhase = this._phase;
      this._phase = 'PAUSED';
    }
  }

  settleNow(): void {
    if (this._phase === 'VICTORY' || this._phase === 'DEATH') return;
    this.pausedFromPhase = null;
    this._phase = 'VICTORY';
  }

  jumpToFloor(floor: number): void {
    this._floor = Math.max(1, Math.min(4, Math.floor(floor)));
    this.configureTopicFloorState(this._floor);
    this._phase = 'LAYER_INTRO';
    this.phaseTimerSec = ENGINE_CONSTANTS.LAYER_INTRO_SEC;
    this.phaseElapsedSec = 0;
    this.pausedFromPhase = null;
    this.pendingFloorAdvance = false;
  }

  /**
   * Debug helper: immediately trigger STAGE_CLEAR -> PORTRAIT_TRANSITION in Topic mode
   * (or open supply SHOP_OPEN in Endless mode).
   */
  debugForceStageAdvance(): RunDirectorTickResult {
    const prevPhase = this._phase;
    if (this._mode === 'topic' && this._floor < 4) {
      this._elitesDefeated = this._elitesTotal;
      this._phase = 'STAGE_CLEAR';
      this.phaseTimerSec = ENGINE_CONSTANTS.STAGE_CLEAR_SEC;
      this.phaseElapsedSec = 0;
      return {
        phaseChanged: true,
        prevPhase,
        phase: 'STAGE_CLEAR',
        triggerStageClear: true,
      };
    }
    this._wave += 1;
    this.pendingFloorAdvance = false;
    this._phase = 'SHOP_OPEN';
    return {
      phaseChanged: true,
      prevPhase,
      phase: 'SHOP_OPEN',
      openShop: true,
      shopReason: 'wave_supply',
    };
  }

  getLayerTitle(
    floor: number,
    layerName: string,
    locale: LocaleCode = 'en-US'
  ): string {
    const f = Math.max(1, Math.floor(floor));
    const zhOrdinals = pickL(
      locale,
      '',
      '一二三四五六七八九十'
    );
    const ordinal = f <= 10 && zhOrdinals ? zhOrdinals[f - 1] : String(f);
    const cleanedName = layerName.replace(/^L\d+\+?\s*·\s*/i, '').trim();
    return pickL(
      locale,
      cleanedName ? `Floor ${f} · ${cleanedName}` : `Floor ${f}`,
      cleanedName ? `第${ordinal}层 · ${cleanedName}` : `第${ordinal}层`
    );
  }
}
