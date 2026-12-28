import { describe, expect, it } from 'vitest';
import {
  getLayerConfigForFloor,
  L1_ROOTS_LAYER,
  L2_TRUNK_LAYER,
  L3_CANOPY_LAYER,
  L4_CLOUD_LAYER,
  pointInPolygon,
  polygonCenter,
} from '@/config/layers';
import {
  computeEndlessScaling,
  computeHeroLevelStats,
  ENDLESS_BOSS_SCORE_INTERVAL,
  ENDLESS_SHOP_MIN_COOLDOWN_SEC,
  ENDLESS_WAVE_DURATION_SEC,
  getNextEndlessSupplyScore,
  TOPIC_FLOOR_RULES,
} from '@/config/progression';
import {
  computeDifficultyMultipliers,
  FREE_DURATION_OPTIONS,
  isBossFloor,
} from '@/config/run';
import { UPGRADE_DEFS } from '@/config/upgrades';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import { RunDirector } from '@/game/systems/RunDirector';
import { UpgradeSystem } from '@/game/systems/UpgradeSystem';

describe('V1.1 RunDirector state machine (vine-free Endless + strict Topic 4-floor)', () => {
  it('enforces strict Topic floor progression: requires BOTH score >= target AND all elites defeated -> STAGE_CLEAR -> PORTRAIT_TRANSITION -> SHOP_OPEN -> LAYER_INTRO', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'topic',
      topicId: 'sweet_vs_salty_tofu',
      topicTitle: '甜豆花还是咸豆花？',
      freeDurationSec: 0,
      startFloor: 1,
      heroId: 'acorn_knight',
    });

    expect(director.phase).toBe('RUN_INTRO');
    expect(director.floor).toBe(1);
    expect(director.elitesTotal).toBe(TOPIC_FLOOR_RULES[1].elitesRequired);
    expect(director.getTargetFloorScore()).toBe(1200);

    // Finish RUN_INTRO -> COMBAT
    const toCombat = director.update(ENGINE_CONSTANTS.RUN_INTRO_SEC, 0, 0);
    expect(toCombat.phaseChanged).toBe(true);
    expect(toCombat.phase).toBe('COMBAT');

    // Mid-floor shop triggers at 50% score delta (600 pts on L1)
    const midShop = director.update(1, 1, 620);
    expect(midShop.phaseChanged).toBe(true);
    expect(midShop.phase).toBe('SHOP_OPEN');
    expect(midShop.shopReason).toBe('mid_floor');
    director.completeShopClose();
    expect(director.phase).toBe('COMBAT');

    // Reaching 1200 pts WITHOUT killing 2 elites must NOT clear the stage
    const scoreOnly = director.update(1, 1, 1300);
    expect(scoreOnly.phaseChanged).toBe(false);
    expect(director.phase).toBe('COMBAT');

    // Killing 2 elites when score < 1200 must also NOT clear
    director.recordMonsterKill(true);
    director.recordMonsterKill(true);
    expect(director.elitesRemaining).toBe(0);
    const elitesOnly = director.update(1, 1, 1100);
    expect(elitesOnly.phaseChanged).toBe(false);
    expect(director.phase).toBe('COMBAT');

    // Meeting BOTH score >= 1200 AND 2/2 elites -> STAGE_CLEAR!
    const stageClear = director.update(0.1, 0.1, 1250);
    expect(stageClear.phaseChanged).toBe(true);
    expect(stageClear.phase).toBe('STAGE_CLEAR');
    expect(stageClear.triggerStageClear).toBe(true);

    // After 0.7s STAGE_CLEAR -> PORTRAIT_TRANSITION
    const portrait = director.update(ENGINE_CONSTANTS.STAGE_CLEAR_SEC, 0, 1250);
    expect(portrait.phaseChanged).toBe(true);
    expect(portrait.phase).toBe('PORTRAIT_TRANSITION');
    expect(portrait.startPortraitTransition).toBe(true);

    // Cannot skip before 0.6s
    director.update(0.3, 0, 1250);
    expect(director.getPortraitTransitionSnapshot(2)?.canSkip).toBe(false);
    expect(director.skipPortraitTransition()).toBeNull();

    // Can skip after 0.6s -> enters SHOP_OPEN on Floor 2!
    director.update(0.35, 0, 1250);
    expect(director.getPortraitTransitionSnapshot(2)?.canSkip).toBe(true);
    const skipped = director.skipPortraitTransition();
    expect(skipped?.phase).toBe('SHOP_OPEN');
    expect(skipped?.enteredLayer).toBe(2);
    expect(director.floor).toBe(2);
    expect(director.getTargetFloorScore()).toBe(3000);

    // Closing floor-advance shop enters LAYER_INTRO -> COMBAT
    director.completeShopClose();
    expect(director.phase).toBe('LAYER_INTRO');
    const l2Combat = director.update(ENGINE_CONSTANTS.LAYER_INTRO_SEC, 0, 1250);
    expect(l2Combat.phase).toBe('COMBAT');
  });

  it('runs Endless mode on a single arena with score-driven supply shops and 2500-pt Boss Phantom waves', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'free',
      topicId: '',
      topicTitle: '',
      freeDurationSec: 0,
    });

    // Defaults to fixed L3 Canopy arena and unlimited survival
    expect(director.floor).toBe(3);
    expect(director.remainingTimeSec).toBeNull();

    director.update(ENGINE_CONSTANTS.RUN_INTRO_SEC, 0, 0);
    expect(director.phase).toBe('COMBAT');

    // Crossing first supply milestone (450 pts) opens SHOP_OPEN and advances wave
    const shop1 = director.update(5, 5, 460);
    expect(shop1.phase).toBe('SHOP_OPEN');
    expect(shop1.shopReason).toBe('wave_supply');
    expect(director.wave).toBe(2);
    expect(director.floor).toBe(3); // Stays on single scene!
    director.completeShopClose();
    expect(director.phase).toBe('COMBAT');

    // Min 20s cooldown prevents back-to-back shop popups on sudden score burst
    const suppressed = director.update(5, 5, 1200);
    expect(suppressed.phaseChanged).toBe(false);
    expect(director.phase).toBe('COMBAT');

    // After cooldown expires, time+kills wave trigger works too
    director.update(ENDLESS_SHOP_MIN_COOLDOWN_SEC, ENDLESS_SHOP_MIN_COOLDOWN_SEC, 900);
    for (let i = 0; i < 8; i++) director.recordMonsterKill(false);
    const shop2 = director.update(ENDLESS_WAVE_DURATION_SEC, ENDLESS_WAVE_DURATION_SEC, 900);
    expect(shop2.phase).toBe('SHOP_OPEN');
    director.completeShopClose();

    // Crossing 2500 pts spawns Endless Boss Phantom!
    const bossWave = director.update(1, 1, ENDLESS_BOSS_SCORE_INTERVAL);
    expect(bossWave.phase).toBe('BOSS');
    expect(bossWave.spawnEndlessBoss).toBe(true);

    // Defeating Endless Boss Phantom opens reward shop and continues Endless run!
    director.notifyBossDefeated();
    expect(director.phase).toBe('SHOP_OPEN');
    director.completeShopClose();
    expect(director.phase).toBe('COMBAT');
  });

  it('supports optional timed Endless mode with TIME_UP deferral during Boss and voice actions', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'free',
      topicId: '',
      topicTitle: '',
      freeDurationSec: 180,
    });
    director.update(ENGINE_CONSTANTS.RUN_INTRO_SEC, 0, 0);

    director.update(155, 155, 100);
    expect(director.remainingTimeSec).toBe(25);
    expect(director.isFinalCountdown).toBe(true);

    const timeUp = director.update(30, 30, 100);
    expect(timeUp.phase).toBe('TIME_UP');
    expect(timeUp.triggerTimeUp).toBe(true);

    director.chooseTimeUpAction('extend_2m');
    expect(director.phase).toBe('COMBAT');
    expect(director.remainingTimeSec).toBe(120);

    expect(director.matchTimeUpVoice('我要结算了', 'zh-CN')).toBe('settle');
    expect(director.matchTimeUpVoice('再继续说两分钟', 'zh-CN')).toBe('extend_2m');
    expect(director.matchTimeUpVoice('go unlimited', 'en-US')).toBe('unlimited');

    director.settleNow();
    expect(director.phase).toBe('VICTORY');
  });

  it('handles Topic L4 Boss victory cleanly', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'topic',
      topicId: 'sweet_vs_salty_tofu',
      topicTitle: '甜豆花还是咸豆花？',
      freeDurationSec: 0,
      startFloor: 4,
    });

    const bossTick = director.update(ENGINE_CONSTANTS.RUN_INTRO_SEC, 0, 5500);
    expect(bossTick.phase).toBe('BOSS');
    expect(bossTick.startBoss).toBe(true);

    director.notifyBossDefeated();
    expect(director.phase).toBe('VICTORY');
  });
});

describe('V1.1 UpgradeSystem (vine_affinity removed, charge unlocked by default)', () => {
  it('removes vine_affinity, includes coin_magnet & crit_master (11 upgrades total), and unlocks Space charge from Lv.1', () => {
    expect(UPGRADE_DEFS.length).toBe(11);
    expect(UPGRADE_DEFS.some((u) => (u.id as string) === 'vine_affinity')).toBe(false);
    expect(UPGRADE_DEFS.some((u) => u.id === 'coin_magnet')).toBe(true);
    expect(UPGRADE_DEFS.some((u) => u.id === 'crit_master')).toBe(true);

    const upgrades = new UpgradeSystem(() => 0.42);
    expect(upgrades.getModifiers().chargeUnlocked).toBe(true);

    // Random choices exclude breathless_chant since it is already unlocked
    const choices = upgrades.rollChoices();
    expect(choices.length).toBe(3);
    expect(choices.some((c) => c.id === 'breathless_chant')).toBe(false);
  });
});

describe('V1.1 Progression & Layer Configs', () => {
  it('scales unbounded hero levels and endless score-driven threat accurately', () => {
    const lv1 = computeHeroLevelStats(1, 20, 100);
    const lv10 = computeHeroLevelStats(10, 20, 100);
    expect(lv1.atkMult).toBe(1);
    expect(lv1.maxHp).toBe(100);
    expect(lv10.atkMult).toBeCloseTo(2.35, 4);
    expect(lv10.maxHp).toBe(235);

    const s0 = computeEndlessScaling(0, 1);
    const s3000 = computeEndlessScaling(3000, 4);
    expect(s0.threat).toBe(1);
    expect(s3000.threat).toBe(6);
    expect(s3000.hpMult).toBeGreaterThan(s0.hpMult);
    expect(s3000.spawnIntervalSec).toBeLessThan(s0.spawnIntervalSec);

    expect(getNextEndlessSupplyScore(0)).toBe(450);
    expect(getNextEndlessSupplyScore(450)).toBe(1100);
    expect(getNextEndlessSupplyScore(6500)).toBe(8700);

    expect(FREE_DURATION_OPTIONS[0].value).toBe(0);
    expect(isBossFloor('topic', 4)).toBe(true);
    expect(isBossFloor('free', 4)).toBe(false);

    const endlessDiff = computeDifficultyMultipliers(3, 120, {
      mode: 'free',
      score: 1800,
      wave: 3,
    });
    expect(endlessDiff.hpMult).toBeGreaterThan(1.5);
  });

  it('resolves L1-L4 layer configs with valid walk polygons', () => {
    expect(getLayerConfigForFloor(1)).toBe(L1_ROOTS_LAYER);
    expect(getLayerConfigForFloor(2)).toBe(L2_TRUNK_LAYER);
    expect(getLayerConfigForFloor(3)).toBe(L3_CANOPY_LAYER);
    expect(getLayerConfigForFloor(4)).toBe(L4_CLOUD_LAYER);

    for (const floor of [1, 2, 3, 4]) {
      const cfg = getLayerConfigForFloor(floor);
      const center = polygonCenter(cfg.walkPolygon);
      expect(pointInPolygon(center, cfg.walkPolygon)).toBe(true);
    }
  });
});
