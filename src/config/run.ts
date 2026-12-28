import {
  computeEndlessScaling,
  getTopicFloorRule,
  TOPIC_FLOOR_RULES,
} from '@/config/progression';
import type { FreeDurationOption, GameMode } from '@/game/core/types';

export interface FreeDurationOptionSpec {
  readonly value: FreeDurationOption;
  readonly labelZh: string;
  readonly labelEn: string;
}

export const FREE_DURATION_OPTIONS: readonly FreeDurationOptionSpec[] = [
  { value: 0, labelZh: '无限生存', labelEn: 'Endless' },
  { value: 300, labelZh: '限时5分', labelEn: '5 min' },
  { value: 180, labelZh: '限时3分', labelEn: '3 min' },
  { value: 480, labelZh: '限时8分', labelEn: '8 min' },
] as const;

export const TOPIC_ELITES_BY_FLOOR: Record<number, number> = {
  1: TOPIC_FLOOR_RULES[1].elitesRequired,
  2: TOPIC_FLOOR_RULES[2].elitesRequired,
  3: TOPIC_FLOOR_RULES[3].elitesRequired,
  4: TOPIC_FLOOR_RULES[4].elitesRequired,
};

export function isBossFloor(mode: GameMode, floor: number): boolean {
  const f = Math.max(1, Math.floor(floor));
  if (mode === 'topic') {
    return f === 4;
  }
  // Endless mode uses score-driven Boss Phantom waves (every 2500 pts) rather than floor climbing
  return false;
}

export interface DifficultyMultipliers {
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  spawnRateMult: number;
  spawnIntervalSec: number;
  scoreMult: number;
}

/**
 * V1.1 dual-mode difficulty scaling:
 * - Endless ('free'): score-driven threat level via `computeEndlessScaling`
 * - Topic ('topic'): strict 4-floor scaling via `TOPIC_FLOOR_RULES`
 */
export function computeDifficultyMultipliers(
  floor: number,
  elapsedSec: number,
  opts?: { mode?: GameMode; score?: number; wave?: number }
): DifficultyMultipliers {
  const mode = opts?.mode ?? 'topic';
  if (mode === 'free') {
    const sc = computeEndlessScaling(opts?.score ?? 0, opts?.wave ?? 1);
    return {
      hpMult: sc.hpMult,
      dmgMult: sc.dmgMult,
      speedMult: sc.speedMult,
      spawnRateMult: 1.55 / sc.spawnIntervalSec,
      spawnIntervalSec: sc.spawnIntervalSec,
      scoreMult: sc.scoreMult,
    };
  }

  const rule = getTopicFloorRule(floor);
  const safeElapsed = Math.max(0, elapsedSec);
  // Slight time pressure bonus if stalling past 2 minutes on the same floor
  const stallMult = 1 + Math.min(0.35, Math.max(0, safeElapsed - 90) * 0.002);
  const hpMult = rule.hpMult * stallMult;
  const spawnIntervalSec = Math.max(0.55, rule.spawnIntervalSec / stallMult);
  return {
    hpMult,
    dmgMult: rule.dmgMult,
    speedMult: rule.speedMult,
    spawnRateMult: 1.5 / spawnIntervalSec,
    spawnIntervalSec,
    scoreMult: 1 + 0.15 * (rule.floor - 1),
  };
}
