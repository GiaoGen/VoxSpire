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
  computeDifficultyMultipliers,
  FREE_DURATION_OPTIONS,
  getFreeEnergyRequired,
  isBossFloor,
  TOPIC_ELITES_BY_FLOOR,
  VINE_ENERGY_REWARDS,
} from '@/config/run';
import { UPGRADE_DEFS, UPGRADE_MAP } from '@/config/upgrades';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import { RunDirector } from '@/game/systems/RunDirector';
import { UpgradeSystem } from '@/game/systems/UpgradeSystem';
import { VineSystem } from '@/game/systems/VineSystem';

describe('Stage 4 RunDirector state machine & Free mode timer', () => {
  it('transitions LAYER_INTRO -> COMBAT -> VINE_READY -> CLIMB -> UPGRADE_PICK -> LAYER_INTRO (next floor)', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'free',
      topicId: '',
      topicTitle: '',
      freeDurationSec: 300,
      startFloor: 1,
    });

    expect(director.phase).toBe('LAYER_INTRO');
    expect(director.floor).toBe(1);
    expect(director.getLayerTitle(1, L1_ROOTS_LAYER.name)).toBe(
      '第一层 · 树根回声洞'
    );

    // Finish 2.0s LAYER_INTRO
    const toCombat = director.update(ENGINE_CONSTANTS.LAYER_INTRO_SEC, 0, 0);
    expect(toCombat.phaseChanged).toBe(true);
    expect(toCombat.prevPhase).toBe('LAYER_INTRO');
    expect(toCombat.phase).toBe('COMBAT');
    expect(director.phase).toBe('COMBAT');

    // Fill vine -> VINE_READY
    director.notifyVineFilled();
    expect(director.phase).toBe('VINE_READY');

    // Finish 1.4s VINE_READY -> CLIMB
    const toClimb = director.update(ENGINE_CONSTANTS.VINE_READY_BLOOM_SEC, 0, 1);
    expect(toClimb.phaseChanged).toBe(true);
    expect(toClimb.phase).toBe('CLIMB');
    expect(director.floor).toBe(1);

    // Finish 3.0s CLIMB -> UPGRADE_PICK on Floor 2
    const toUpgrade = director.update(ENGINE_CONSTANTS.CLIMB_CUTSCENE_SEC, 0, 1);
    expect(toUpgrade.phaseChanged).toBe(true);
    expect(toUpgrade.phase).toBe('UPGRADE_PICK');
    expect(toUpgrade.enteredLayer).toBe(2);
    expect(director.floor).toBe(2);
    expect(director.getAltitudeMeters(0.5)).toBe(45);

    // Pick upgrade -> LAYER_INTRO for Floor 2
    director.completeUpgradePick();
    expect(director.phase).toBe('LAYER_INTRO');
    expect(director.floor).toBe(2);
    expect(director.getLayerTitle(2, L2_TRUNK_LAYER.name)).toBe(
      '第二层 · 树干藤廊'
    );
  });

  it('pauses Free mode timer during LAYER_INTRO, VINE_READY, CLIMB, UPGRADE_PICK, BOSS, PAUSED and defers TIME_UP until Guardian defeat', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'free',
      topicId: '',
      topicTitle: '',
      freeDurationSec: 180,
      startFloor: 1,
    });

    // Paused during LAYER_INTRO
    director.update(1.0, 1.0, 0);
    expect(director.remainingTimeSec).toBe(180);
    director.update(1.0, 1.0, 0);
    expect(director.phase).toBe('COMBAT');
    expect(director.remainingTimeSec).toBe(180);

    // Decrements ONLY during COMBAT
    director.update(10, 10, 0.2);
    expect(director.remainingTimeSec).toBe(170);

    // Paused during PAUSED
    director.togglePause();
    expect(director.phase).toBe('PAUSED');
    director.update(20, 20, 0.2);
    expect(director.remainingTimeSec).toBe(170);
    director.togglePause();
    expect(director.phase).toBe('COMBAT');

    // Paused during VINE_READY, CLIMB, UPGRADE_PICK
    director.notifyVineFilled();
    director.update(1.4, 1.4, 1);
    expect(director.phase).toBe('CLIMB');
    expect(director.remainingTimeSec).toBe(170);

    director.update(3.0, 3.0, 1);
    expect(director.phase).toBe('UPGRADE_PICK');
    expect(director.remainingTimeSec).toBe(170);

    director.update(15, 15, 0);
    expect(director.remainingTimeSec).toBe(170);

    // Jump to L4 Cloud Guardian (BOSS)
    director.jumpToFloor(4);
    const enterBoss = director.update(ENGINE_CONSTANTS.LAYER_INTRO_SEC, 2, 0);
    expect(enterBoss.phase).toBe('BOSS');
    expect(enterBoss.startBoss).toBe(true);

    // Paused during BOSS
    director.update(45, 45, 0);
    expect(director.remainingTimeSec).toBe(170);

    // If timer hits 0 during BOSS, defer TIME_UP until Guardian is defeated
    director.expireTimer();
    expect(director.phase).toBe('BOSS');
    expect(director.pendingTimeUpAfterBoss).toBe(true);

    // Defeating Guardian now opens TIME_UP
    director.notifyBossDefeated();
    expect(director.phase).toBe('TIME_UP');

    // Extending 2 minutes after defeating Guardian resumes climb via VINE_READY
    director.chooseTimeUpAction('extend_2m');
    expect(director.remainingTimeSec).toBe(120);
    expect(director.phase).toBe('VINE_READY');
  });

  it('triggers TIME_UP in COMBAT, supports extend_2m / unlimited / settle, and flags final countdown', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'free',
      topicId: '',
      topicTitle: '',
      freeDurationSec: 180,
      startFloor: 1,
    });
    director.update(ENGINE_CONSTANTS.LAYER_INTRO_SEC, 0, 0);

    director.update(155, 155, 0.4);
    expect(director.remainingTimeSec).toBe(25);
    expect(director.isFinalCountdown).toBe(true);

    const timeUpTick = director.update(30, 30, 0.4);
    expect(timeUpTick.phaseChanged).toBe(true);
    expect(timeUpTick.phase).toBe('TIME_UP');
    expect(timeUpTick.triggerTimeUp).toBe(true);

    // Extend +2m resumes COMBAT
    director.chooseTimeUpAction('extend_2m');
    expect(director.phase).toBe('COMBAT');
    expect(director.remainingTimeSec).toBe(120);

    // Switch to unlimited
    director.update(120, 120, 0.5);
    expect(director.phase).toBe('TIME_UP');
    director.chooseTimeUpAction('unlimited');
    expect(director.phase).toBe('COMBAT');
    expect(director.remainingTimeSec).toBeNull();
    expect(director.isFinalCountdown).toBe(false);

    // Settle from pause or directly
    director.settleNow();
    expect(director.phase).toBe('VICTORY');
  });

  it('handles Topic mode Boss victory cleanly', () => {
    const director = new RunDirector();
    director.startRun({
      mode: 'topic',
      topicId: 'sweet_vs_salty_tofu',
      topicTitle: '甜豆花还是咸豆花？',
      freeDurationSec: 0,
      startFloor: 4,
    });

    const bossTick = director.update(ENGINE_CONSTANTS.LAYER_INTRO_SEC, 0, 0);
    expect(bossTick.phase).toBe('BOSS');
    expect(bossTick.startBoss).toBe(true);

    director.notifyBossDefeated();
    expect(director.phase).toBe('VICTORY');
  });

  it('matches zh-CN and en-US voice keywords for all 3 TimeUp options', () => {
    const director = new RunDirector();

    expect(director.matchTimeUpVoice('我要结算了', 'zh-CN')).toBe('settle');
    expect(director.matchTimeUpVoice('结束本局', 'zh-CN')).toBe('settle');
    expect(director.matchTimeUpVoice('再继续说两分钟', 'zh-CN')).toBe(
      'extend_2m'
    );
    expect(director.matchTimeUpVoice('再来一次', 'zh-CN')).toBe('extend_2m');
    expect(director.matchTimeUpVoice('不限时，说到尽兴', 'zh-CN')).toBe(
      'unlimited'
    );

    expect(director.matchTimeUpVoice('end run now', 'en-US')).toBe('settle');
    expect(director.matchTimeUpVoice('finish please', 'en-US')).toBe('settle');
    expect(director.matchTimeUpVoice('give me more time', 'en-US')).toBe(
      'extend_2m'
    );
    expect(director.matchTimeUpVoice('continue climbing', 'en-US')).toBe(
      'extend_2m'
    );
    expect(director.matchTimeUpVoice('extend two minutes', 'en-US')).toBe(
      'extend_2m'
    );
    expect(director.matchTimeUpVoice('go unlimited', 'en-US')).toBe(
      'unlimited'
    );
    expect(director.matchTimeUpVoice('endless mode', 'en-US')).toBe(
      'unlimited'
    );
    expect(director.matchTimeUpVoice('hello world', 'en-US')).toBeNull();
  });
});

describe('Stage 4 UpgradeSystem', () => {
  it('defines all 10 v3 §4.8 upgrades and guarantees breathless_chant on first pick', () => {
    expect(UPGRADE_DEFS.length).toBe(10);
    expect(UPGRADE_MAP.breathless_chant.maxStacks).toBe(1);

    const upgrades = new UpgradeSystem(() => 0.42);
    const firstChoices = upgrades.rollChoices();
    expect(firstChoices.length).toBe(3);
    expect(firstChoices.some((c) => c.id === 'breathless_chant')).toBe(true);

    // Picking breathless_chant unlocks charging
    const idx = firstChoices.findIndex((c) => c.id === 'breathless_chant');
    const picked = upgrades.pickByIndex(idx);
    expect(picked?.id).toBe('breathless_chant');
    expect(upgrades.getModifiers().chargeUnlocked).toBe(true);

    // Subsequent rolls exclude maxed-out breathless_chant
    const nextChoices = upgrades.rollChoices();
    expect(nextChoices.length).toBe(3);
    expect(nextChoices.some((c) => c.id === 'breathless_chant')).toBe(false);
  });

  it('computes exact v3 §4.8 stacking modifiers and respects debug charge override', () => {
    const upgrades = new UpgradeSystem(() => 0.1);

    const base = upgrades.getModifiers();
    expect(base.chargeUnlocked).toBe(false);
    expect(base.wowCooldownSec).toBe(20);
    expect(base.speechShieldReduction).toBe(0.3);
    expect(base.breakVulnMult).toBe(2.0);
    expect(base.breakHealHp).toBe(0);
    expect(base.vineEnergyMult).toBe(1.0);
    expect(base.chargeMaxSec).toBe(12);
    expect(base.maxInspirationSec).toBe(6);

    upgrades.setChargeUnlockedOverride(true);
    expect(upgrades.getModifiers().chargeUnlocked).toBe(true);
    upgrades.setChargeUnlockedOverride(false);
    expect(upgrades.getModifiers().chargeUnlocked).toBe(false);

    // Use real Math.random for varied rolls
    const varied = new UpgradeSystem();
    const pickTarget = (id: keyof typeof UPGRADE_MAP) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const choices = varied.rollChoices();
        const found = choices.findIndex((c) => c.id === id);
        if (found >= 0) {
          varied.pickByIndex(found);
          return;
        }
      }
      throw new Error(`Failed to roll ${id}`);
    };

    pickTarget('quote_collector');
    expect(varied.getModifiers().wowCooldownSec).toBe(14);
    pickTarget('quote_collector');
    expect(varied.getModifiers().wowCooldownSec).toBe(10);
    pickTarget('quote_collector');
    expect(varied.getModifiers().wowCooldownSec).toBe(8);

    pickTarget('speech_shield_plus');
    expect(varied.getModifiers().speechShieldReduction).toBe(0.4);
    pickTarget('speech_shield_plus');
    expect(varied.getModifiers().speechShieldReduction).toBe(0.5);
    pickTarget('speech_shield_plus');
    expect(varied.getModifiers().speechShieldReduction).toBe(0.6);

    pickTarget('break_master');
    expect(varied.getModifiers().breakVulnMult).toBe(3.0);
    expect(varied.getModifiers().breakHealHp).toBe(5);
    pickTarget('break_master');
    expect(varied.getModifiers().breakVulnMult).toBe(3.5);
    expect(varied.getModifiers().breakHealHp).toBe(10);
    pickTarget('break_master');
    expect(varied.getModifiers().breakVulnMult).toBe(4.0);
    expect(varied.getModifiers().breakHealHp).toBe(15);

    pickTarget('vine_affinity');
    expect(varied.getModifiers().vineEnergyMult).toBeCloseTo(1.2, 5);
    pickTarget('vine_affinity');
    expect(varied.getModifiers().vineEnergyMult).toBeCloseTo(1.4, 5);
  });

  it('matches Chinese and English upgrade card names, aliases, and ordinal numbers', () => {
    const upgrades = new UpgradeSystem(() => 0.0);
    const choices = upgrades.rollChoices();
    expect(choices.length).toBe(3);

    // Slot 0 is breathless_chant
    expect(upgrades.matchVoiceChoice('选屏息咏唱', 'zh-CN')).toBe(0);
    expect(upgrades.matchVoiceChoice('breathless chant please', 'en-US')).toBe(
      0
    );
    expect(upgrades.matchVoiceChoice('第一张', 'zh-CN')).toBe(0);
    expect(upgrades.matchVoiceChoice('一', 'zh-CN')).toBe(0);
    expect(upgrades.matchVoiceChoice('1', 'zh-CN')).toBe(0);
    expect(upgrades.matchVoiceChoice('first', 'en-US')).toBe(0);
    expect(upgrades.matchVoiceChoice('one', 'en-US')).toBe(0);

    // Slot 1 & 2 ordinal matching
    expect(upgrades.matchVoiceChoice('第二个', 'zh-CN')).toBe(1);
    expect(upgrades.matchVoiceChoice('second card', 'en-US')).toBe(1);
    expect(upgrades.matchVoiceChoice('选三', 'zh-CN')).toBe(2);
    expect(upgrades.matchVoiceChoice('third option', 'en-US')).toBe(2);

    // Card name matching for slot 1 & slot 2
    expect(upgrades.matchVoiceChoice(`我要${choices[1].nameZh}`, 'zh-CN')).toBe(
      1
    );
    expect(
      upgrades.matchVoiceChoice(`pick ${choices[2].nameEn}`, 'en-US')
    ).toBe(2);
  });
});

describe('Stage 4 VineSystem', () => {
  it('awards 0 energy for VoiceBolt, fills on content energy with multiplier, and triggers halfway strawman once', () => {
    const vine = new VineSystem();
    vine.configureFloor('free', 1);
    expect(vine.getEnergyRequired()).toBe(120);

    // VoiceBolt gives 0 energy
    const boltRes = vine.addEnergy(VINE_ENERGY_REWARDS.voiceBolt, 1.4);
    expect(boltRes.gained).toBe(0);
    expect(vine.getEnergy()).toBe(0);
    expect(vine.getProgress()).toBe(0);

    // Content energy crosses 50% (60/120)
    const midRes = vine.addEnergy(50, 1.2); // 50 * 1.2 = 60
    expect(midRes.gained).toBeCloseTo(60, 5);
    expect(midRes.crossedHalfway).toBe(true);
    expect(midRes.justFilled).toBe(false);
    expect(vine.hasTriggeredHalfwayStrawman()).toBe(false);

    vine.markHalfwayStrawmanSpawned();
    expect(vine.hasTriggeredHalfwayStrawman()).toBe(true);

    // Fill to 100%
    const fillRes = vine.addEnergy(60, 1.0);
    expect(fillRes.justFilled).toBe(true);
    expect(fillRes.crossedHalfway).toBe(false);
    expect(vine.isFull()).toBe(true);
    expect(vine.getProgress()).toBe(1);
  });

  it('tracks Topic elites and triggers elitesShaken once at 150s stall', () => {
    const vine = new VineSystem();
    vine.configureFloor('topic', 1);
    expect(vine.getElitesTotal()).toBe(TOPIC_ELITES_BY_FLOOR[1]);
    expect(vine.getElitesRemaining()).toBe(2);

    // Free-mode addEnergy is ignored in Topic mode
    expect(vine.addEnergy(50, 1).gained).toBe(0);

    // Defeat 1 of 2 elites
    const first = vine.recordEliteDefeated();
    expect(first.justFilled).toBe(false);
    expect(vine.getProgress()).toBe(0.5);
    expect(vine.getElitesRemaining()).toBe(1);

    // Stall timer hits 150s -> elitesShaken flips once
    expect(vine.update(149).justBecameShaken).toBe(false);
    expect(vine.isElitesShaken()).toBe(false);

    expect(vine.update(1).justBecameShaken).toBe(true);
    expect(vine.isElitesShaken()).toBe(true);

    // Does not fire again
    expect(vine.update(10).justBecameShaken).toBe(false);

    // Defeat final elite -> full!
    const second = vine.recordEliteDefeated();
    expect(second.justFilled).toBe(true);
    expect(vine.isFull()).toBe(true);
    expect(vine.getProgress()).toBe(1);
  });
});

describe('Stage 4 Difficulty Curve & Multi-Layer Config', () => {
  it('computes exact v3 §3.6 difficulty multipliers and Free energy curve', () => {
    expect(FREE_DURATION_OPTIONS.map((o) => o.value)).toEqual([
      180, 300, 480, 0,
    ]);

    const d1 = computeDifficultyMultipliers(1, 0);
    expect(d1.hpMult).toBeCloseTo(1.0, 5);
    expect(d1.spawnRateMult).toBeCloseTo(1.0, 5);
    expect(d1.spawnIntervalSec).toBeCloseTo(1.6, 5);

    // Floor 3, 5 minutes elapsed: (1 + 0.5) * (1 + 0.2) = 1.8
    const d3 = computeDifficultyMultipliers(3, 300);
    expect(d3.hpMult).toBeCloseTo(1.8, 5);
    expect(d3.spawnIntervalSec).toBeCloseTo(1.6 / 1.8, 5);

    // High floor clamps spawnIntervalSec at 0.55s
    const dHigh = computeDifficultyMultipliers(15, 600);
    expect(dHigh.spawnIntervalSec).toBe(0.55);

    expect(getFreeEnergyRequired(1)).toBe(120);
    expect(getFreeEnergyRequired(2)).toBe(150);
    expect(getFreeEnergyRequired(3)).toBe(180);
    expect(getFreeEnergyRequired(4)).toBe(200);
    expect(getFreeEnergyRequired(5)).toBe(200);
    expect(getFreeEnergyRequired(6)).toBe(216);
    expect(getFreeEnergyRequired(7)).toBe(233);

    expect(isBossFloor('topic', 3)).toBe(false);
    expect(isBossFloor('topic', 4)).toBe(true);
    expect(isBossFloor('topic', 7)).toBe(false);

    expect(isBossFloor('free', 3)).toBe(false);
    expect(isBossFloor('free', 4)).toBe(true);
    expect(isBossFloor('free', 5)).toBe(false);
    expect(isBossFloor('free', 6)).toBe(false);
    expect(isBossFloor('free', 7)).toBe(true);
    expect(isBossFloor('free', 10)).toBe(true);
  });

  it('resolves L1-L7 layer configs with valid walk polygons and dusk/night/aurora cycling', () => {
    expect(getLayerConfigForFloor(1)).toBe(L1_ROOTS_LAYER);
    expect(getLayerConfigForFloor(2)).toBe(L2_TRUNK_LAYER);
    expect(getLayerConfigForFloor(3)).toBe(L3_CANOPY_LAYER);
    expect(getLayerConfigForFloor(4)).toBe(L4_CLOUD_LAYER);

    const l5 = getLayerConfigForFloor(5);
    expect(l5.bgTextureKey).toBe('bg/l5_dusk');
    expect(l5.overlayHex).toBe('#4A3A6E');
    expect(l5.ambientParticles).toBe('stars');
    expect(l5.name).toBe('L5 · 云上晚霞');

    const l6 = getLayerConfigForFloor(6);
    expect(l6.bgTextureKey).toBe('bg/l5_night');
    expect(l6.overlayHex).toBe('#2A2347');
    expect(l6.name).toBe('L6 · 云上星夜');

    const l7 = getLayerConfigForFloor(7);
    expect(l7.bgTextureKey).toBe('bg/l5_aurora');
    expect(l7.overlayHex).toBe('#2D6B6E');
    expect(l7.name).toBe('L7 · 云上极光');

    const l8 = getLayerConfigForFloor(8);
    expect(l8.bgTextureKey).toBe('bg/l5_dusk');
    expect(l8.name).toBe('L8 · 云上晚霞');

    for (const floor of [1, 2, 3, 4, 5, 6, 7]) {
      const cfg = getLayerConfigForFloor(floor);
      const center = polygonCenter(cfg.walkPolygon);
      expect(pointInPolygon(center, cfg.walkPolygon)).toBe(true);
    }
  });
});
