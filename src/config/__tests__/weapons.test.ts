import { describe, expect, it } from 'vitest';
import {
  getStarterWeaponId,
  getWeaponDef,
  getWeaponRefineDamageMult,
  getWeaponsForHero,
  WEAPON_DEFS,
} from '@/config/weapons';
import { STAGE1_ASSET_KEYS } from '@/game/core/AssetLoader';

describe('V1.1-P4 18 Bespoke Weapons Catalog & Asset Integrity', () => {
  it('defines 18 unique weapons (6 per class) with 18 distinct archetypes', () => {
    expect(WEAPON_DEFS).toHaveLength(18);
    expect(getWeaponsForHero('acorn_knight')).toHaveLength(6);
    expect(getWeaponsForHero('firefly_weaver')).toHaveLength(6);
    expect(getWeaponsForHero('feather_ranger')).toHaveLength(6);

    const ids = new Set(WEAPON_DEFS.map((w) => w.id));
    const archetypes = new Set(WEAPON_DEFS.map((w) => w.archetype));
    expect(ids.size).toBe(18);
    expect(archetypes.size).toBe(18);
  });

  it('ensures every weapon textureKey is registered in AssetLoader', () => {
    const assetSet = new Set<string>(STAGE1_ASSET_KEYS);
    for (const w of WEAPON_DEFS) {
      expect(assetSet.has(w.textureKey)).toBe(true);
      expect(w.damageMult).toBeGreaterThanOrEqual(1.0);
    }

    // Also verify all V1.1-P4 bespoke weapon FX texture keys exist in AssetLoader
    const requiredFxKeys = [
      'fx/slash_flame',
      'fx/slash_thorn',
      'fx/lightning_arc',
      'fx/slash_cross',
      'fx/slash_dragon',
      'fx/orb_frost',
      'fx/orb_void',
      'fx/burst_frost',
      'fx/pillar_thunder',
      'fx/burst_aurora',
      'fx/burst_genesis',
      'fx/arrow_gale',
      'fx/proj_pinecone',
      'fx/proj_moonblade',
      'fx/burst_explosion',
      'fx/burst_skyfall',
    ];
    for (const key of requiredFxKeys) {
      expect(assetSet.has(key)).toBe(true);
    }
  });

  it('provides valid starter weapons and unbounded +18%/level refine scaling', () => {
    expect(getWeaponDef(getStarterWeaponId('acorn_knight')).shopPrice).toBe(0);
    expect(getWeaponDef(getStarterWeaponId('firefly_weaver')).shopPrice).toBe(0);
    expect(getWeaponDef(getStarterWeaponId('feather_ranger')).shopPrice).toBe(0);

    expect(getWeaponRefineDamageMult(0)).toBeCloseTo(1.0, 5);
    expect(getWeaponRefineDamageMult(1)).toBeCloseTo(1.18, 5);
    expect(getWeaponRefineDamageMult(5)).toBeCloseTo(1.9, 5);
    expect(getWeaponRefineDamageMult(10)).toBeCloseTo(2.8, 5);
  });
});
