import { describe, expect, it } from 'vitest';
import {
  BASE_WAVE_DURATION_SEC,
  computeWaveScaling,
  DIFFICULTY_PRESETS,
  TOPIC_TOTAL_WAVES,
  WAVES_PER_REST,
} from '@/config/difficulty';
import { getLayerConfigById, SELECTABLE_MAPS } from '@/config/layers';
import { getStarterWeaponId, getWeaponsForHero } from '@/config/weapons';
import { computeResponsiveViewport } from '@/game/core/Viewport';
import { rollChestLoot, rollChestLootCount } from '@/game/systems/ChestLootSystem';
import { RunDirector } from '@/game/systems/RunDirector';

describe('V1.2 Difficulty & Continuous Roguelite Wave Scaling', () => {
  it('orders Chill < Standard < Hyper in monster threat and wave quotas', () => {
    const chill = computeWaveScaling(2, 'chill', 'free');
    const standard = computeWaveScaling(2, 'standard', 'free');
    const hyper = computeWaveScaling(2, 'hyper', 'free');

    expect(chill.hpMult).toBeLessThan(standard.hpMult);
    expect(standard.hpMult).toBeLessThan(hyper.hpMult);

    expect(chill.dmgMult).toBeLessThan(standard.dmgMult);
    expect(standard.dmgMult).toBeLessThan(hyper.dmgMult);

    expect(chill.totalMonstersInWave).toBeLessThan(
      standard.totalMonstersInWave
    );
    expect(standard.totalMonstersInWave).toBeLessThan(
      hyper.totalMonstersInWave
    );

    expect(DIFFICULTY_PRESETS.chill.baseSpeechShieldReduction).toBeGreaterThan(
      DIFFICULTY_PRESETS.standard.baseSpeechShieldReduction
    );
    expect(DIFFICULTY_PRESETS.chill.restDurationSec).toBeGreaterThan(
      DIFFICULTY_PRESETS.hyper.restDurationSec
    );
  });

  it('paces 3 continuous waves (~2.5-3 min) per rest and triggers Boss on Wave 9 in Topic mode', () => {
    const w1 = computeWaveScaling(1, 'standard', 'topic');
    const w2 = computeWaveScaling(2, 'standard', 'topic');
    const w3 = computeWaveScaling(3, 'standard', 'topic');
    const w9 = computeWaveScaling(TOPIC_TOTAL_WAVES, 'standard', 'topic');

    expect(WAVES_PER_REST).toBe(3);
    expect(BASE_WAVE_DURATION_SEC * WAVES_PER_REST).toBeGreaterThanOrEqual(150);
    expect(w1.triggersRestAfterWave).toBe(false);
    expect(w2.triggersRestAfterWave).toBe(false);
    expect(w3.triggersRestAfterWave).toBe(true);

    expect(w1.isBossWave).toBe(false);
    expect(w3.isBossWave).toBe(false);
    expect(w9.isBossWave).toBe(true);
    expect(w9.hpMult).toBeGreaterThan(w1.hpMult);
  });

  it('fills 16:9 viewport cleanly without snapping down to 640x360 on 1440x705 windows', () => {
    const v = computeResponsiveViewport(1420, 705);
    expect(v.displayHeight).toBe(705);
    expect(v.displayWidth).toBeGreaterThan(1240);
    expect(v.scale).toBeGreaterThan(1.9);
  });

  it('provides 3 exclusive biome maps with valid LayerConfigs and zero overlapping rosters', () => {
    expect(SELECTABLE_MAPS.length).toBe(3);
    const seen = new Set<string>();
    for (const m of SELECTABLE_MAPS) {
      const cfg = getLayerConfigById(m.id);
      expect(cfg.id).toBe(m.id);
      expect(cfg.walkPolygon.length).toBeGreaterThanOrEqual(4);
      expect(cfg.spawnPoints.length).toBeGreaterThanOrEqual(4);
      expect(cfg.biomeRoster).toBeDefined();
      if (cfg.biomeRoster) {
        const allKinds = new Set([
          ...cfg.biomeRoster.early,
          ...cfg.biomeRoster.mid,
          ...cfg.biomeRoster.late,
          ...cfg.biomeRoster.elites,
          cfg.biomeRoster.bossKind,
          cfg.biomeRoster.treasureKind,
        ]);
        for (const k of allKinds) {
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }
    }
  });
});

describe('V1.2 Weighted Chest Loot System (1 most common, 3 rarest)', () => {
  it('produces weighted 1 > 2 > 3 item count distribution over many rolls', () => {
    const counts = { 1: 0, 2: 0, 3: 0 };
    for (let i = 0; i < 600; i++) {
      const n = rollChestLootCount('standard');
      counts[n] += 1;
    }
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(counts[3]);
    expect(counts[3]).toBeGreaterThan(0);
  });

  it('only drops 1..3 items and weapons belonging to the active hero', () => {
    const validIds = new Set(
      getWeaponsForHero('feather_ranger').map((w) => w.id)
    );
    const starter = getStarterWeaponId('feather_ranger');
    for (let i = 0; i < 30; i++) {
      const loot = rollChestLoot({
        heroId: 'feather_ranger',
        currentWeaponId: starter,
        weaponRefine: 0,
        ownedUpgrades: {},
        currentCardCount: 1,
        difficulty: 'hyper',
        wave: 3,
      });
      expect(loot.length).toBeGreaterThanOrEqual(1);
      expect(loot.length).toBeLessThanOrEqual(3);
      for (const item of loot) {
        if (item.kind === 'weapon' && item.weaponId) {
          expect(validIds.has(item.weaponId)).toBe(true);
        }
      }
    }
  });
});

describe('V1.2 RunDirector Continuous 3-Wave Cycle + WAVE_REST', () => {
  it('advances continuous waves seamlessly and rests every 3 waves until Wave 9 Boss Victory', () => {
    const dir = new RunDirector();
    dir.setWaveIntermissionMode(true);
    dir.startRun({
      mode: 'topic',
      topicId: 'sweet_vs_salty_tofu',
      topicTitle: '豆花甜咸之争',
      freeDurationSec: 0,
      difficulty: 'standard',
      mapId: 'l3_canopy',
      heroId: 'acorn_knight',
    });

    dir.update(2.0, 2.0, 0);
    expect(dir.phase).toBe('COMBAT');
    expect(dir.wave).toBe(1);
    expect(dir.totalWaves).toBe(TOPIC_TOTAL_WAVES);

    // Waves 1->2->3 continuously without rest
    dir.advanceContinuousWave();
    expect(dir.wave).toBe(2);
    expect(dir.phase).toBe('COMBAT');

    dir.advanceContinuousWave();
    expect(dir.wave).toBe(3);
    expect(dir.phase).toBe('COMBAT');

    // After Wave 3 -> Rest -> Wave 4
    const restRes = dir.completeCurrentWave();
    expect(restRes.phase).toBe('WAVE_REST');
    dir.finishWaveRest();
    expect(dir.wave).toBe(4);
    expect(dir.phase).toBe('COMBAT');

    // Advance up to Wave 9 Boss
    for (let w = 4; w < TOPIC_TOTAL_WAVES; w++) {
      dir.advanceContinuousWave();
    }
    expect(dir.wave).toBe(TOPIC_TOTAL_WAVES);
    expect(dir.phase).toBe('BOSS');

    dir.notifyBossDefeated();
    expect(dir.phase).toBe('VICTORY');
  });
});
