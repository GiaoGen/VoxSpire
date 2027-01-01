import type { GameMode, MonsterId } from '@/game/core/types';

export interface HeroLevelStats {
  heroLevel: number;
  atkMult: number;
  effectiveBaseAtk: number;
  maxHp: number;
  attackCadenceMult: number;
  critChanceBonus: number;
}

export interface EndlessScaling {
  threat: number;
  wave: number;
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  spawnIntervalSec: number;
  eliteChance: number;
  scoreMult: number;
}

export interface TopicFloorRule {
  readonly floor: 1 | 2 | 3 | 4;
  readonly targetScore: number;
  readonly elitesRequired: number;
  readonly hpMult: number;
  readonly dmgMult: number;
  readonly speedMult: number;
  readonly spawnIntervalSec: number;
}

export const ENDLESS_SUPPLY_MILESTONES: readonly number[] = [
  450, 1100, 2000, 3200, 4700, 6500,
];
export const ENDLESS_SUPPLY_POST_STEP = 2200;
export const ENDLESS_WAVE_DURATION_SEC = 45;
export const ENDLESS_WAVE_MIN_KILLS = 8;
export const ENDLESS_SHOP_MIN_COOLDOWN_SEC = 20;
export const ENDLESS_BOSS_SCORE_INTERVAL = 2500;
/** V1.3: MaxHP only grows during rest intermissions (and via gear), never infinitely during combat level-ups */
export const REST_MAX_HP_BONUS = 15;

export const TOPIC_FLOOR_RULES: Readonly<Record<1 | 2 | 3 | 4, TopicFloorRule>> = {
  1: {
    floor: 1,
    targetScore: 1200,
    elitesRequired: 2,
    hpMult: 1.0,
    dmgMult: 1.0,
    speedMult: 1.0,
    spawnIntervalSec: 1.5,
  },
  2: {
    floor: 2,
    targetScore: 3000,
    elitesRequired: 2,
    hpMult: 1.45,
    dmgMult: 1.15,
    speedMult: 1.08,
    spawnIntervalSec: 1.25,
  },
  3: {
    floor: 3,
    targetScore: 5500,
    elitesRequired: 3,
    hpMult: 2.05,
    dmgMult: 1.32,
    speedMult: 1.16,
    spawnIntervalSec: 1.05,
  },
  4: {
    floor: 4,
    targetScore: 5500,
    elitesRequired: 0,
    hpMult: 2.5,
    dmgMult: 1.45,
    speedMult: 1.2,
    spawnIntervalSec: 2.6,
  },
};

export function getTopicFloorRule(floor: number): TopicFloorRule {
  const clamped = Math.max(1, Math.min(4, Math.floor(floor))) as 1 | 2 | 3 | 4;
  return TOPIC_FLOOR_RULES[clamped];
}

export function getPreviousTopicTargetScore(floor: number): number {
  const f = Math.max(1, Math.min(4, Math.floor(floor)));
  if (f <= 1) return 0;
  return getTopicFloorRule(f - 1).targetScore;
}

/**
 * Hero unbounded in-run level progression (Lv.1 -> infinity).
 * V1.3: In-combat level-ups scale offense only (+10% ATK, +3% cadence, +1.5% crit/lv)
 * and keep maxHp strictly equal to baseMaxHp (no infinite mid-combat HP bloat).
 */
export function computeHeroLevelStats(
  heroLevel: number,
  baseAtk: number,
  baseMaxHp: number
): HeroLevelStats {
  const lv = Math.max(1, Math.floor(heroLevel));
  const atkMult = 1 + (lv - 1) * 0.1;
  const maxHp = Math.round(baseMaxHp);
  const attackCadenceMult = Math.min(1.8, 1 + (lv - 1) * 0.03);
  const critChanceBonus = Math.min(0.35, (lv - 1) * 0.015);
  return {
    heroLevel: lv,
    atkMult,
    effectiveBaseAtk: Math.round(baseAtk * atkMult),
    maxHp,
    attackCadenceMult,
    critChanceBonus,
  };
}

/**
 * Endless mode score-driven enemy difficulty scaling.
 */
export function computeEndlessScaling(
  score: number,
  wave = 1
): EndlessScaling {
  const safeScore = Math.max(0, Number.isFinite(score) ? score : 0);
  const threat = 1 + Math.floor(safeScore / 600);
  const hpMult =
    1 +
    0.18 * (threat - 1) +
    0.028 * Math.pow(Math.max(0, threat - 1), 1.35);
  const dmgMult = 1 + 0.08 * (threat - 1);
  const speedMult = Math.min(1.55, 1 + 0.028 * (threat - 1));
  const spawnIntervalSec = Math.max(0.48, 1.55 / (1 + 0.12 * (threat - 1)));
  const eliteChance = Math.min(0.32, 0.06 + 0.025 * (threat - 1));
  const scoreMult = 1 + 0.15 * (threat - 1);
  return {
    threat,
    wave: Math.max(1, Math.floor(wave)),
    hpMult,
    dmgMult,
    speedMult,
    spawnIntervalSec,
    eliteChance,
    scoreMult,
  };
}

/**
 * Returns the next endless supply shop score threshold strictly greater than `score`.
 */
export function getNextEndlessSupplyScore(score: number): number {
  const safe = Math.max(0, Math.floor(score));
  for (let i = 0; i < ENDLESS_SUPPLY_MILESTONES.length; i++) {
    if (ENDLESS_SUPPLY_MILESTONES[i] > safe) {
      return ENDLESS_SUPPLY_MILESTONES[i];
    }
  }
  const last = ENDLESS_SUPPLY_MILESTONES[ENDLESS_SUPPLY_MILESTONES.length - 1];
  const steps = Math.floor((safe - last) / ENDLESS_SUPPLY_POST_STEP) + 1;
  return last + steps * ENDLESS_SUPPLY_POST_STEP;
}

/**
 * Base kill score per monster species (V1.1 §6.1).
 */
export const MONSTER_BASE_SCORE: Readonly<Record<string, number>> = {
  parrot: 30,
  mushroom_goblin: 36,
  mole_nitpicker: 38,
  root_golem: 180,
  squirrel: 42,
  thorn_beetle: 48,
  vine_bat: 44,
  scarecrow: 200,
  pollen_wisp: 52,
  chameleon_sophist: 56,
  hornet_heckler: 240,
  cloud_crow: 60,
  owl_king: 800,
  // V1.3 biome-exclusive monsters & gilded treasure monsters
  sting_wasp: 40,
  thorn_spider: 46,
  acid_grub: 44,
  brood_mantis: 210,
  hive_queen: 850,
  glow_mycelium: 48,
  spore_effigy: 220,
  mycelium_matriarch: 850,
  gale_falcon: 52,
  sky_griffin: 240,
  storm_owl_guard: 240,
  golden_scarab: 150,
  golden_truffle: 150,
  golden_parrot: 150,
};

export function getMonsterBaseScore(id: MonsterId | string): number {
  return MONSTER_BASE_SCORE[id] ?? 30;
}

/**
 * Converts AI (or deterministic offline) content quality (0..100) into delayed bonus points.
 * Formula from V1.1 §3.1:
 * - totalQuality < 35 => 0
 * - else round(min(450, ((totalQuality - 25) / 10)^1.55 * 28 * modeWeight))
 */
export function computeAiContentBonus(
  totalQuality: number,
  mode: GameMode
): number {
  const q = Math.max(0, Math.min(100, Number.isFinite(totalQuality) ? totalQuality : 0));
  if (q < 35) return 0;
  const modeWeight = mode === 'topic' ? 1.25 : 1.0;
  const rawBonus = Math.pow((q - 25) / 10, 1.55) * 28 * modeWeight;
  return Math.round(Math.min(450, rawBonus));
}

export type SummaryGrade = 'S' | 'A' | 'B' | 'C';

const GRADE_SETTLEMENT_BASE: Readonly<Record<SummaryGrade, number>> = {
  S: 900,
  A: 550,
  B: 260,
  C: 80,
};

/**
 * Post-run content valuation settlement bonus points (V1.1 §3.2).
 * Scales by valid utterance factor (full bonus at >= 6 valid utterances) to prevent short-run farming.
 */
export function computeSettlementBonus(params: {
  grade: SummaryGrade;
  contentValuationScore: number;
  validUtteranceCount: number;
}): number {
  const base = GRADE_SETTLEMENT_BASE[params.grade] ?? 80;
  const valuation = Math.max(
    0,
    Math.min(100, Number.isFinite(params.contentValuationScore) ? params.contentValuationScore : 0)
  );
  const validCount = Math.max(0, Math.floor(params.validUtteranceCount));
  const validSpeakerFactor = Math.min(1.0, validCount / 6);
  return Math.round((base + valuation * 6) * validSpeakerFactor);
}

/**
 * Post-run meta pine-cone coins earned from final score (V1.1 §4.1).
 */
export function computeMetaCoinsReward(
  finalScore: number,
  victory: boolean
): number {
  const safeScore = Math.max(0, Math.floor(finalScore));
  return Math.max(10, Math.floor(safeScore / 45)) + (victory ? 40 : 0);
}
