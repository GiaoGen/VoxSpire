import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './Viewport';

export const ENGINE_CONSTANTS = {
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  /** Target UI snapshot throttle (<= 15Hz per architecture redline) */
  UI_SNAPSHOT_INTERVAL_SEC: 1 / 15,
  /** Clamp raw delta time to prevent physics jumps after tab switch */
  MAX_RAW_DT_SEC: 0.05,
  /** Max concurrent monsters on screen (v3 spec) */
  MAX_MONSTERS: 30,
  /** Stage 1 base spawn interval in seconds */
  BASE_SPAWN_INTERVAL_SEC: 1.55,
  /** Minimum horizontal delta before flipping facing direction (hysteresis) */
  FACING_HYSTERESIS_PX: 6,
  /** Hero invulnerability window after taking damage */
  HERO_INVULN_SEC: 0.45,
  /** Hero speech shield grace window after stopping speech */
  SPEECH_SHIELD_GRACE_SEC: 0.3,
  /** Speech shield incoming damage reduction (20%, aligned with Standard difficulty) */
  SPEECH_SHIELD_REDUCTION: 0.2,
  /** Hero death slow-mo scale & duration */
  DEATH_SLOWMO_SCALE: 0.25,
  DEATH_SLOWMO_SEC: 0.6,
  /** Monster hit flash duration */
  MONSTER_FLASH_SEC: 0.08,
  /** Monster death pop duration before burst */
  MONSTER_DEATH_POP_SEC: 0.06,
  /** Damage number merge window per monster */
  DAMAGE_MERGE_WINDOW_SEC: 0.15,
  /** Crit hit-stop duration */
  CRIT_HITSTOP_SEC: 0.04,
  /** Wow full-screen ultimate hit-stop duration */
  WOW_HITSTOP_SEC: 0.065,
  /** Word bullet volley stagger interval */
  WORD_BULLET_STAGGER_SEC: 0.04,
  /** Light of Speech radii (logical px) */
  LIGHT_BASE_RADIUS: 72,
  LIGHT_VOLUME_BONUS_MAX: 48,
  LIGHT_STREAK_BONUS_MAX: 32,
  LIGHT_STREAK_RATE_PER_SEC: 4,
  LIGHT_SILENCE_SHRINK_DELAY_SEC: 3.0,
  LIGHT_SILENCE_RADIUS: 56,
  /** Coin magnet pickup radius */
  COIN_MAGNET_RADIUS: 92,
  COIN_COLLECT_RADIUS: 14,
  /** Bottom HUD safe zone margin inside logical canvas */
  HUD_BOTTOM_SAFE_Y: 304,
  /** Knight passive heal on high-density crit & internal cooldown */
  KNIGHT_CRIT_HEAL: 5,
  KNIGHT_CRIT_HEAL_ICD_SEC: 3.5,
  /** Ranger combo stacks needed for screen-piercing golden feather arrow */
  RANGER_GOLDEN_COMBO: 5,
  /** Stage 2: Space Focus Slow-Mo & Breathless Chant (屏息咏唱) */
  FOCUS_TIME_SCALE: 0.2,
  INSPIRATION_MAX_SEC: 6.0,
  INSPIRATION_RECHARGE_VALID_SEC: 0.8,
  INSPIRATION_RECHARGE_CRIT_BONUS_SEC: 0.6,
  CHARGE_MAX_SEC: 12.0,
  CHARGE_BURST_HITSTOP_SEC: 0.065,
  CHARGE_BURST_SHAKE_PX: 6,
  /** Topic spark appears after 4s of silence */
  SPARK_SILENCE_DELAY_SEC: 4.0,
  /** Audio ducking & lowpass ramps */
  AUDIO_DUCK_RAMP_SEC: 0.12,
  BGM_SPEECH_DUCK_GAIN: 0.398, // -8 dB
  SFX_SPEECH_DUCK_GAIN: 0.631, // -4 dB
  LOWPASS_NORMAL_HZ: 16000,
  LOWPASS_FOCUS_HZ: 800,
  /** Stage 3: Bubbles, Defense Break, AI Queue & Wow Rewards */
  MAX_BUBBLES_FREE: 2,
  MAX_BUBBLES_TOPIC: 3,
  STUBBORN_DAMAGE_MULT: 0.5,
  DEFENSE_BREAK_STUN_SEC: 1.5,
  DEFENSE_BREAK_VULN_MULT: 2.0,
  DEFENSE_BREAK_COIN_MULT: 3,
  WOW_COOLDOWN_SEC: 20.0,
  WOW_MAX_CARDS: 3,
  WOW_OVERLOAD_DURATION_SEC: 8.0,
  WOW_SPEECHLESS_DURATION_SEC: 8.0,
  WOW_STORM_DURATION_SEC: 6.0,
  WOW_FROST_DURATION_SEC: 4.0,
  FIREFLY_PASSIVE_BONUS: 1.35,
  AI_ANALYZE_MIN_UTTERANCES: 2,
  AI_ANALYZE_MAX_INTERVAL_SEC: 6.0,
  AI_ANALYZE_TIMEOUT_MS: 6000,
  /** V1.1: Dual-mode stage cadence, portrait transition & boss constants */
  RUN_INTRO_SEC: 1.8,
  LAYER_INTRO_SEC: 1.2,
  STAGE_CLEAR_SEC: 0.7,
  PORTRAIT_TRANSITION_SEC: 2.0,
  PORTRAIT_SKIP_UNLOCK_SEC: 0.6,
  STAGE_CLEAR_HEAL_RATIO: 0.2,
  TOPIC_ELITE_STALL_SEC: 150.0,
  BOSS_READ_SLOW_SCALE: 0.25,
  BOSS_READ_SLOW_SEC: 2.0,
  BOSS_SHIELD_HP: 80,
  BOSS_SHIELD_BREAK_STUN_SEC: 2.5,
  BOSS_DIVE_INTERVAL_SEC: 8.0,
  BOSS_DIVE_TELEGRAPH_SEC: 0.8,
  BOSS_SUMMON_INTERVAL_SEC: 12.0,
  FREE_EXTEND_SEC: 120,
  FINAL_COUNTDOWN_SEC: 30,
} as const;
