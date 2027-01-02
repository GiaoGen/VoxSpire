import type { DifficultyId } from '@/game/core/types';

export interface DifficultyPreset {
  readonly id: DifficultyId;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly badgeZh: string;
  readonly badgeEn: string;
  readonly descZh: string;
  readonly descEn: string;
  readonly accentHex: string;
  readonly bgHex: string;
  readonly hpMult: number;
  readonly dmgMult: number;
  readonly speedMult: number;
  readonly spawnIntervalMult: number; // >1 slower spawns, <1 faster spawns
  readonly maxActiveMonsters: number;
  readonly waveQuotaMult: number;
  readonly playerSpeedMult: number;
  readonly playerFireRateMult: number;
  readonly baseSpeechShieldReduction: number; // e.g. 0.45 = 45% dmg reduction while speaking
  readonly restDurationSec: number; // ~18-28s wave intermission rest
  readonly restHealRatio: number; // % of maxHp restored each wave rest
  /** Weighted odds [1-item, 2-item, 3-item]: 1 item is always most likely, 3 is rarest jackpot */
  readonly chestDropWeights: readonly [number, number, number];
  readonly chestRareBoost: number; // >1 boosts epic/legendary weapon odds
  readonly scoreMult: number;
}

export const DIFFICULTY_PRESETS: Readonly<Record<DifficultyId, DifficultyPreset>> =
  {
    chill: {
      id: 'chill',
      labelZh: '🌿 悠闲畅聊',
      labelEn: '🌿 Chill Chat',
      badgeZh: '低强度',
      badgeEn: 'Relaxed',
      descZh: '可停顿 3–5 秒慢慢思考，高回血、舒缓割草，专注表达与收集酷炫武器',
      descEn: 'Pause 3–5s to think freely, generous heals & chill mowing to collect weapons',
      accentHex: '#B5CF6A',
      bgHex: '#1E3A2A',
      hpMult: 0.65,
      dmgMult: 0.6,
      speedMult: 0.74,
      spawnIntervalMult: 1.25,
      maxActiveMonsters: 14,
      waveQuotaMult: 0.85,
      playerSpeedMult: 1.08,
      playerFireRateMult: 1.08,
      baseSpeechShieldReduction: 0.25,
      restDurationSec: 13,
      restHealRatio: 0.35,
      chestDropWeights: [60, 30, 10],
      chestRareBoost: 1.15,
      scoreMult: 1.0,
    },
    standard: {
      id: 'standard',
      labelZh: '⚔ 标准论战',
      labelEn: '⚔ Standard',
      badgeZh: '推荐',
      badgeEn: 'Recommended',
      descZh: '张弛有度，连续割草 2.5–3 分钟后休整开箱，正常停顿 2–3 秒无压力',
      descEn: 'Balanced rhythm with continuous roguelite waves and steady escalation',
      accentHex: '#FFD166',
      bgHex: '#3E2A20',
      hpMult: 0.84,
      dmgMult: 0.85,
      speedMult: 0.86,
      spawnIntervalMult: 1.05,
      maxActiveMonsters: 20,
      waveQuotaMult: 1.0,
      playerSpeedMult: 1.04,
      playerFireRateMult: 1.02,
      baseSpeechShieldReduction: 0.2,
      restDurationSec: 10,
      restHealRatio: 0.25,
      chestDropWeights: [60, 30, 10],
      chestRareBoost: 1.0,
      scoreMult: 1.15,
    },
    hyper: {
      id: 'hyper',
      labelZh: '🔥 极速狂潮',
      labelEn: '🔥 Hyper Chaos',
      badgeZh: '高强度',
      badgeEn: 'Intense',
      descZh: '高密怪潮 + 疾风弹幕 + 高额稀有率，满屏割草高风险高分极致爽游！',
      descEn: 'Dense swarms, rapid-fire tempo, boosted rare drops & 1.4x score',
      accentHex: '#F08A6E',
      bgHex: '#6A2430',
      hpMult: 1.05,
      dmgMult: 1.05,
      speedMult: 1.08,
      spawnIntervalMult: 0.68,
      maxActiveMonsters: 30,
      waveQuotaMult: 1.38,
      playerSpeedMult: 1.16,
      playerFireRateMult: 1.28,
      baseSpeechShieldReduction: 0.15,
      restDurationSec: 8,
      restHealRatio: 0.18,
      chestDropWeights: [50, 35, 15],
      chestRareBoost: 1.75,
      scoreMult: 1.4,
    },
  };

export const DIFFICULTY_LIST: readonly DifficultyPreset[] = [
  DIFFICULTY_PRESETS.chill,
  DIFFICULTY_PRESETS.standard,
  DIFFICULTY_PRESETS.hyper,
];

export function getDifficultyPreset(id?: DifficultyId | null): DifficultyPreset {
  if (id && id in DIFFICULTY_PRESETS) {
    return DIFFICULTY_PRESETS[id];
  }
  return DIFFICULTY_PRESETS.standard;
}

export interface WaveCombatScaling {
  wave: number;
  waveDurationSec: number;
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  spawnIntervalSec: number;
  maxActiveMonsters: number;
  totalMonstersInWave: number;
  elitesInWave: number;
  isBossWave: boolean;
  triggersRestAfterWave: boolean;
  scoreMult: number;
}

/**
 * Roguelite cadence: 3 continuous waves (~55s each ≈ 2.5–3 minutes of nonstop
 * swarm combat) before each Treasure Chest & Rest intermission.
 * Topic mode runs 3 full cycles = 9 waves (Wave 9 is the Owl King Boss climax).
 */
export const WAVES_PER_REST = 3;
export const BASE_WAVE_DURATION_SEC = 55;
export const TOPIC_TOTAL_WAVES = 9;

/**
 * Unified progressive roguelite wave scaling for both Topic (9-wave / 3-round
 * debate) and Endless (unbounded continuous waves) across all 3 difficulties.
 */
export function computeWaveScaling(
  wave: number,
  difficultyId: DifficultyId,
  mode: 'topic' | 'free'
): WaveCombatScaling {
  const w = Math.max(1, Math.floor(wave));
  const diff = getDifficultyPreset(difficultyId);
  const isBossWave =
    mode === 'topic' ? w >= TOPIC_TOTAL_WAVES : w >= 6 && w % 6 === 0;
  const triggersRestAfterWave =
    mode === 'topic'
      ? w === 3 || w === 6 || w === 8
      : w % WAVES_PER_REST === 0;

  // Each wave runs ~55s (3 continuous waves ≈ 2.75–3 minutes of roguelite mowing)
  const waveDurationSec = isBossWave ? 65 : BASE_WAVE_DURATION_SEC;

  const waveHp = 1 + (w - 1) * 0.14 + Math.max(0, w - 4) * 0.04;
  const waveDmg = 1 + (w - 1) * 0.08;
  const waveSpeed = Math.min(1.42, 1 + (w - 1) * 0.03);
  const baseInterval = Math.max(0.45, 1.35 / (1 + (w - 1) * 0.11));

  // Continuous roguelite pacing: generous monster count throughout the 55s wave
  const rawQuota = isBossWave ? 18 : 22 + (w - 1) * 6;
  const totalMonstersInWave = Math.max(
    14,
    Math.round(rawQuota * diff.waveQuotaMult)
  );
  const elitesInWave = isBossWave
    ? 1
    : w === 1
      ? difficultyId === 'hyper'
        ? 1
        : 0
      : Math.min(4, Math.floor(w / 2) + (difficultyId === 'hyper' ? 1 : 0));

  return {
    wave: w,
    waveDurationSec,
    hpMult: Number((waveHp * diff.hpMult).toFixed(3)),
    dmgMult: Number((waveDmg * diff.dmgMult).toFixed(3)),
    speedMult: Number(Math.min(1.55, waveSpeed * diff.speedMult).toFixed(3)),
    spawnIntervalSec: Number(
      Math.max(0.36, baseInterval * diff.spawnIntervalMult).toFixed(3)
    ),
    maxActiveMonsters: diff.maxActiveMonsters,
    totalMonstersInWave,
    elitesInWave,
    isBossWave,
    triggersRestAfterWave,
    scoreMult: Number(((1 + (w - 1) * 0.12) * diff.scoreMult).toFixed(3)),
  };
}
