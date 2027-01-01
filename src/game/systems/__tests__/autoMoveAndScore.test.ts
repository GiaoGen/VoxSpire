import { describe, expect, it, vi } from 'vitest';
import { HERO_CONFIGS } from '@/config/characters';
import { computeWaveScaling, DIFFICULTY_PRESETS } from '@/config/difficulty';
import { L3_CANOPY_LAYER } from '@/config/layers';
import { computeHeroLevelStats, REST_MAX_HP_BONUS } from '@/config/progression';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  DensityResult,
  EnemyProjectileReadonly,
  GroundHazardReadonly,
  HeroId,
  PickupReadonly,
} from '@/game/core/types';
import type { Monster } from '@/game/entities/Monster';
import type { Player } from '@/game/entities/Player';
import { AutoMoveSystem } from '@/game/systems/AutoMoveSystem';
import { ScoreSystem } from '@/game/systems/ScoreSystem';

function makeMockPlayer(overrides?: {
  x?: number;
  y?: number;
  hp?: number;
  maxHp?: number;
  heroId?: HeroId;
  moveSpeed?: number;
  dead?: boolean;
}): Player {
  const heroId = overrides?.heroId ?? 'feather_ranger';
  const cfg = {
    ...HERO_CONFIGS[heroId],
    moveSpeed: overrides?.moveSpeed ?? HERO_CONFIGS[heroId].moveSpeed,
  };
  return {
    heroId,
    config: cfg,
    x: overrides?.x ?? 320,
    y: overrides?.y ?? 190,
    vx: 0,
    vy: 0,
    hp: overrides?.hp ?? cfg.maxHp,
    maxHp: overrides?.maxHp ?? cfg.maxHp,
    dead: overrides?.dead ?? false,
  } as unknown as Player;
}

function makeMockMonster(overrides?: {
  x?: number;
  y?: number;
  state?: 'chase' | 'telegraph' | 'strike' | 'cooldown' | 'dying';
  attackRange?: number;
  alive?: boolean;
}): Monster {
  const alive = overrides?.alive ?? true;
  return {
    x: overrides?.x ?? 360,
    y: overrides?.y ?? 190,
    state: overrides?.state ?? 'chase',
    config: {
      attackRange: overrides?.attackRange ?? 28,
    },
    isAlive: () => alive,
    getActiveDiveLane: () => null,
  } as unknown as Monster;
}

function makeDensity(overrides: Partial<DensityResult> = {}): DensityResult {
  return {
    cleanText: '论点清晰有理有据让人信服',
    contentUnits: ['论', '点', '清', '晰', '有', '理'],
    noveltyRatio: 1.0,
    bulletCount: 6,
    bulletDamageMult: 1.0,
    isValid: true,
    isCrit: false,
    ...overrides,
  };
}

describe('V1.3 AutoMoveSystem (16-dir Context Steering, TCPA, Hazards, Pickups & Auto-Sidestep)', () => {
  const arena = L3_CANOPY_LAYER.walkPolygon;

  it('steers perpendicularly out of an incoming horizontal projectile trajectory (TCPA lookahead)', () => {
    const autoMove = new AutoMoveSystem(arena);
    const player = makeMockPlayer({ x: 320, y: 190 });
    // Bullet approaching from the left at 180 px/s, 80px away -> t_impact ≈ 0.44s (> 0.24s, normal steering)
    const projectile: EnemyProjectileReadonly = {
      id: 'p1',
      x: 240,
      y: 190,
      vx: 180,
      vy: 0,
      radius: 6,
      damage: 12,
      age: 0,
      maxAge: 2.0,
      grazed: false,
    };

    for (let i = 0; i < 6; i++) {
      autoMove.update(0.03, player, [], { projectiles: [projectile] });
    }

    // Hero must cut sharply perpendicular (along Y) rather than fleeing straight along X
    expect(Math.abs(player.vy)).toBeGreaterThan(Math.abs(player.vx));
    expect(Math.abs(player.y - 190)).toBeGreaterThan(6);
    expect(autoMove.isSidestepping()).toBe(false);
  });

  it('triggers Auto-Sidestep on imminent projectile impact (< 0.24s), invokes callback, and respects agility-scaled cooldown', () => {
    const autoMove = new AutoMoveSystem(arena);
    const player = makeMockPlayer({ x: 320, y: 190, moveSpeed: 88 });
    const onSidestep = vi.fn();

    // Bullet only 24px away at 180 px/s -> t_impact = 0.133s < 0.24s!
    const imminentBullet: EnemyProjectileReadonly = {
      id: 'p_fast',
      x: 296,
      y: 190,
      vx: 180,
      vy: 0,
      radius: 6,
      damage: 15,
      age: 0,
      maxAge: 2.0,
      grazed: false,
    };

    autoMove.update(0.016, player, [], {
      projectiles: [imminentBullet],
      dodgeAgilityPct: 0,
      onSidestep,
    });

    expect(onSidestep).toHaveBeenCalledTimes(1);
    expect(autoMove.isSidestepping()).toBe(true);
    // Burst speed should be ~2.1x base move speed
    const speed = Math.hypot(player.vx, player.vy);
    expect(speed).toBeGreaterThan(player.config.moveSpeed * 1.9);
    // Sidestep direction should be predominantly perpendicular to horizontal bullet
    const [, , dirX, dirY] = onSidestep.mock.calls[0];
    expect(Math.abs(dirY)).toBeGreaterThan(Math.abs(dirX));

    // Advance past 0.16s sidestep duration
    autoMove.update(0.16, player, [], { projectiles: [] });
    expect(autoMove.isSidestepping()).toBe(false);

    // Still on base 1.8s cooldown after only 1.0s: must NOT re-trigger
    autoMove.update(1.0, player, [], { projectiles: [] });
    const secondBullet: EnemyProjectileReadonly = {
      ...imminentBullet,
      id: 'p_fast_2',
      x: player.x - 20,
      y: player.y,
    };
    autoMove.update(0.016, player, [], {
      projectiles: [secondBullet],
      onSidestep,
    });
    expect(onSidestep).toHaveBeenCalledTimes(1);

    // After full remaining cooldown elapses (> 1.8s total), triggers again with agility reduction capped at 1.0s
    autoMove.update(0.9, player, [], { projectiles: [] });
    const thirdBullet: EnemyProjectileReadonly = {
      ...imminentBullet,
      id: 'p_fast_3',
      x: player.x - 20,
      y: player.y,
    };
    autoMove.update(0.016, player, [], {
      projectiles: [thirdBullet],
      dodgeAgilityPct: 0.8, // should clamp CD to min 1.0s
      onSidestep,
    });
    expect(onSidestep).toHaveBeenCalledTimes(2);
    expect(autoMove.getSidestepCooldown()).toBeCloseTo(1.0, 2);

    // reset() clears sidestep state & cooldown cleanly
    autoMove.reset();
    expect(autoMove.isSidestepping()).toBe(false);
    expect(autoMove.getSidestepCooldown()).toBe(0);
  });

  it('evades circle & capsule GroundHazards and triggers sidestep when about to detonate', () => {
    const autoMove = new AutoMoveSystem(arena);
    const player = makeMockPlayer({ x: 320, y: 190 });
    const onSidestep = vi.fn();

    const capsuleHazard: GroundHazardReadonly = {
      id: 'h_cap',
      shape: 'capsule',
      x1: 260,
      y1: 190,
      x2: 380,
      y2: 190,
      radius: 24,
      phase: 'telegraph',
      timeLeft: 0.18,
      totalDuration: 1.0,
      damage: 20,
    };

    autoMove.update(0.02, player, [], {
      hazards: [capsuleHazard],
      onSidestep,
    });

    expect(onSidestep).toHaveBeenCalledTimes(1);
    expect(Math.abs(player.y - 190)).toBeGreaterThan(2);
  });

  it('prioritizes nearby dew pickup when HP < 75% and remains backward compatible with 3-arg update', () => {
    const autoMove = new AutoMoveSystem(arena);
    const injuredPlayer = makeMockPlayer({
      x: 300,
      y: 190,
      hp: 40,
      maxHp: 100,
    });
    const dew: PickupReadonly = { x: 380, y: 190, kind: 'dew' };

    for (let i = 0; i < 8; i++) {
      autoMove.update(0.03, injuredPlayer, [], { pickups: [dew] });
    }
    expect(injuredPlayer.x).toBeGreaterThan(310);

    // 3-arg legacy signature works cleanly with monsters
    const legacyPlayer = makeMockPlayer({ x: 320, y: 190 });
    const telegraphMonster = makeMockMonster({
      x: 350,
      y: 190,
      state: 'telegraph',
    });
    autoMove.reset();
    autoMove.update(0.05, legacyPlayer, [telegraphMonster]);
    expect(legacyPlayer.x).toBeLessThan(320);
  });
});

describe('V1.3 Numerical Tension & Balance Tuning', () => {
  it('removes mid-combat MaxHP growth from computeHeroLevelStats while scaling offense cleanly', () => {
    expect(REST_MAX_HP_BONUS).toBe(15);

    const lv1 = computeHeroLevelStats(1, 20, 110);
    const lv5 = computeHeroLevelStats(5, 20, 110);
    const lv12 = computeHeroLevelStats(12, 20, 110);

    expect(lv1.maxHp).toBe(110);
    expect(lv5.maxHp).toBe(110);
    expect(lv12.maxHp).toBe(110);

    expect(lv5.atkMult).toBeCloseTo(1.4, 4);
    expect(lv5.effectiveBaseAtk).toBe(28);
    expect(lv5.attackCadenceMult).toBeCloseTo(1.12, 4);
    expect(lv5.critChanceBonus).toBeCloseTo(0.06, 4);
  });

  it('applies tightened starting HP, invuln/shield constants, difficulty presets, and Topic W3/W6/W8 rest nodes', () => {
    expect(HERO_CONFIGS.acorn_knight.maxHp).toBe(110);
    expect(HERO_CONFIGS.feather_ranger.maxHp).toBe(90);
    expect(HERO_CONFIGS.firefly_weaver.maxHp).toBe(75);

    expect(ENGINE_CONSTANTS.HERO_INVULN_SEC).toBe(0.45);
    expect(ENGINE_CONSTANTS.SPEECH_SHIELD_REDUCTION).toBe(0.2);
    expect(ENGINE_CONSTANTS.KNIGHT_CRIT_HEAL_ICD_SEC).toBe(3.5);
    expect(ENGINE_CONSTANTS.COIN_MAGNET_RADIUS).toBe(92);

    expect(DIFFICULTY_PRESETS.chill.dmgMult).toBe(0.6);
    expect(DIFFICULTY_PRESETS.standard.dmgMult).toBe(0.85);
    expect(DIFFICULTY_PRESETS.hyper.dmgMult).toBe(1.05);

    expect(DIFFICULTY_PRESETS.chill.baseSpeechShieldReduction).toBe(0.25);
    expect(DIFFICULTY_PRESETS.standard.baseSpeechShieldReduction).toBe(0.2);
    expect(DIFFICULTY_PRESETS.hyper.baseSpeechShieldReduction).toBe(0.15);

    expect(DIFFICULTY_PRESETS.chill.restHealRatio).toBe(0.35);
    expect(DIFFICULTY_PRESETS.standard.restHealRatio).toBe(0.25);
    expect(DIFFICULTY_PRESETS.hyper.restHealRatio).toBe(0.18);

    expect(DIFFICULTY_PRESETS.chill.restDurationSec).toBe(13);
    expect(DIFFICULTY_PRESETS.standard.restDurationSec).toBe(10);
    expect(DIFFICULTY_PRESETS.hyper.restDurationSec).toBe(8);

    // Wave damage scaling +8%/wave
    const w1 = computeWaveScaling(1, 'standard', 'topic');
    const w2 = computeWaveScaling(2, 'standard', 'topic');
    expect(w2.dmgMult).toBeCloseTo(0.85 * 1.08, 3);
    expect(w2.dmgMult).toBeGreaterThan(w1.dmgMult);

    // Topic mode rests after W3, W6, W8 (pre-Boss shopping before W9)
    expect(computeWaveScaling(3, 'standard', 'topic').triggersRestAfterWave).toBe(true);
    expect(computeWaveScaling(6, 'standard', 'topic').triggersRestAfterWave).toBe(true);
    expect(computeWaveScaling(8, 'standard', 'topic').triggersRestAfterWave).toBe(true);
    expect(computeWaveScaling(7, 'standard', 'topic').triggersRestAfterWave).toBe(false);
    expect(computeWaveScaling(9, 'standard', 'topic').triggersRestAfterWave).toBe(false);

    // Endless (free) mode rests every 3 waves
    expect(computeWaveScaling(3, 'standard', 'free').triggersRestAfterWave).toBe(true);
    expect(computeWaveScaling(8, 'standard', 'free').triggersRestAfterWave).toBe(false);
    expect(computeWaveScaling(9, 'standard', 'free').triggersRestAfterWave).toBe(true);
  });
});

describe('V1.3 ScoreSystem (3-Tier ScoreBurstEvent & Speech Flow Fever)', () => {
  it('emits tier 1 (<100), tier 2 (100..349), and tier 3 (>=350 / Boss / legend tags) score bursts', () => {
    const score = new ScoreSystem();

    // Tier 1: normal kill (30 pts)
    score.recordKill('parrot', { stageMult: 1 });
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(1);
    expect(score.getSnapshot().lastScoreBurst?.delta).toBe(30);

    // Tier 2: defense break (120 pts)
    score.recordDefenseBreak(1);
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(2);
    expect(score.getSnapshot().lastScoreBurst?.delta).toBe(120);

    // Tier 3 by threshold (>= 350)
    score.addBonusScore(380, '高能连击');
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(3);
    expect(score.getSnapshot().lastScoreBurst?.delta).toBe(380);

    // Tier 3 by legendary tag even when delta < 350
    score.addBonusScore(180, '神级圆场');
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(3);

    // Tier 3 on Boss kill
    score.recordKill('hive_queen', { isBoss: true, stageMult: 1 });
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(3);

    // Utterance instant alias emits burst
    const pts = score.recordUtteranceInstant(makeDensity());
    expect(pts).toBeGreaterThan(0);
    expect(score.getSnapshot().lastScoreBurst?.delta).toBe(pts);
  });

  it('charges Speech Flow Fever (+0.18 normal, +0.28 crit), decays silently (0.045/s), triggers 8.0s+ 1.25x Fever, and expires cleanly', () => {
    const score = new ScoreSystem();
    score.setFeverExtendSec(2.0);

    // 1 normal utterance -> +0.18
    score.recordUtteranceInstant(makeDensity({ isCrit: false }));
    expect(score.getSnapshot().fever.charge).toBeCloseTo(0.18, 3);
    expect(score.getSnapshot().fever.active).toBe(false);

    // 2s silence -> decays by 0.09 down to 0.09
    score.update(2.0, 2.0, false);
    expect(score.getSnapshot().fever.charge).toBeCloseTo(0.09, 3);

    // While actively speaking, charge does not decay
    score.update(2.0, 2.0, true);
    expect(score.getSnapshot().fever.charge).toBeCloseTo(0.09, 3);

    // 4 crit utterances (+0.28 each -> +1.12) push charge to 1.0 and activate Fever (8.0 + 2.0 = 10.0s)
    score.recordUtteranceInstant(makeDensity({ isCrit: true }));
    score.recordUtteranceInstant(makeDensity({ isCrit: true }));
    score.recordUtteranceInstant(makeDensity({ isCrit: true }));
    expect(score.getSnapshot().fever.active).toBe(false);

    score.recordUtteranceInstant(makeDensity({ isCrit: true }));
    const snap = score.getSnapshot();
    expect(snap.fever.active).toBe(true);
    expect(snap.fever.charge).toBe(1);
    expect(snap.fever.totalSec).toBeCloseTo(10.0, 3);
    expect(snap.fever.remainingSec).toBeCloseTo(10.0, 3);

    // During Fever, all scores receive 1.25x multiplier
    const feverKill = score.recordKill('parrot', { stageMult: 1 });
    expect(feverKill).toBe(Math.round(30 * 1.25));

    const feverBreak = score.recordDefenseBreak(1);
    expect(feverBreak).toBe(Math.round(120 * 1.25));

    const feverBonus = score.addBonusScore(200, '传说妙语');
    expect(feverBonus).toBe(Math.round(200 * 1.25));
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(3);

    // Fever ticks down and ends after remainingSec reaches 0
    score.update(10.1, 10.1);
    expect(score.getSnapshot().fever.active).toBe(false);
    expect(score.getSnapshot().fever.charge).toBe(0);
    expect(score.getSnapshot().fever.remainingSec).toBe(0);

    // Post-Fever score returns to 1.0x
    expect(score.recordKill('parrot', { stageMult: 1 })).toBe(30);
  });
});
