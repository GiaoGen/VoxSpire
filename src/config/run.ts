import type { FreeDurationOption, GameMode } from '@/game/core/types';

export interface FreeDurationOptionSpec {
  readonly value: FreeDurationOption;
  readonly labelZh: string;
  readonly labelEn: string;
}

export const FREE_DURATION_OPTIONS: readonly FreeDurationOptionSpec[] = [
  { value: 180, labelZh: '3分钟', labelEn: '3 min' },
  { value: 300, labelZh: '5分钟', labelEn: '5 min' },
  { value: 480, labelZh: '8分钟', labelEn: '8 min' },
  { value: 0, labelZh: '不限时', labelEn: 'Unlimited' },
] as const;

export const FREE_VINE_ENERGY_BY_FLOOR: Record<number, number> = {
  1: 120,
  2: 150,
  3: 180,
};

export const TOPIC_ELITES_BY_FLOOR: Record<number, number> = {
  1: 2,
  2: 2,
  3: 3,
};

export function getFreeEnergyRequired(floor: number): number {
  const f = Math.max(1, Math.floor(floor));
  if (f <= 3) {
    return FREE_VINE_ENERGY_BY_FLOOR[f] ?? 180;
  }
  if (f === 4) {
    return 200;
  }
  return Math.round(200 * Math.pow(1.08, f - 5));
}

export function isBossFloor(mode: GameMode, floor: number): boolean {
  const f = Math.max(1, Math.floor(floor));
  if (mode === 'topic') {
    return f === 4;
  }
  return f >= 4 && (f - 4) % 3 === 0;
}

export interface DifficultyMultipliers {
  hpMult: number;
  spawnRateMult: number;
  spawnIntervalSec: number;
}

/**
 * Exact v3 §3.6 difficulty curve:
 * (1 + 0.25 * max(0, floor - 1)) * (1 + 0.04 * (elapsedSec / 60))
 * spawnIntervalSec = max(0.55, 1.6 / spawnRateMult)
 */
export function computeDifficultyMultipliers(
  floor: number,
  elapsedSec: number
): DifficultyMultipliers {
  const safeFloor = Math.max(1, floor);
  const safeElapsed = Math.max(0, elapsedSec);
  const mult =
    (1 + 0.25 * Math.max(0, safeFloor - 1)) *
    (1 + 0.04 * (safeElapsed / 60));
  const spawnIntervalSec = Math.max(0.55, 1.6 / mult);
  return {
    hpMult: mult,
    spawnRateMult: mult,
    spawnIntervalSec,
  };
}

export const VINE_ENERGY_REWARDS = {
  wordBulletHit: 1,
  killNormal: 1,
  killElite: 6,
  defenseBreak: 8,
  wowNormal: 15,
  wowLegendary: 25,
  chargeRelease: 5,
  voiceBolt: 0,
} as const;
