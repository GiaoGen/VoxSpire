import { describe, expect, it } from 'vitest';
import { MONSTER_CONFIGS } from '@/config/monsters';
import { computeHeroLevelStats } from '@/config/progression';
import { getWeaponsForHero, WEAPON_DEFS } from '@/config/weapons';
import {
  computeHoneLevelCost,
  computeRerollCost,
  ShopSystem,
} from '@/game/systems/ShopSystem';
import { UpgradeSystem } from '@/game/systems/UpgradeSystem';

function makeDeterministicRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

describe('ShopSystem & V1.1-P3 Progression/Catalogs', () => {
  it('opens with 4 slots, class-matched weapon in Slot 0, and preserves level-up banner', () => {
    const rng = makeDeterministicRng(7);
    const shop = new ShopSystem(rng);
    const upgrades = new UpgradeSystem(rng);

    const snap = shop.openShop({
      heroId: 'acorn_knight',
      heroLevel: 2,
      equippedWeaponId: 'knight_acorn_blade',
      weaponRefine: 0,
      runCoins: 80,
      hpRatio: 0.9,
      upgradeSystem: upgrades,
      levelUpBanner: {
        fromLevel: 1,
        toLevel: 2,
        atkPctGain: 15,
        maxHpGain: 15,
        healedHp: 20,
      },
    });

    expect(snap.open).toBe(true);
    expect(snap.slots).toHaveLength(4);
    expect(snap.levelUpBanner?.toLevel).toBe(2);
    expect(snap.rerollCost).toBe(10);
    expect(snap.honeLevelCost).toBe(computeHoneLevelCost(2));

    const slot0 = snap.slots[0];
    expect(slot0.kind === 'weapon' || slot0.kind === 'weapon_refine').toBe(true);
    if (slot0.weaponId) {
      expect(slot0.weaponId.startsWith('knight_')).toBe(true);
    }
  });

  it('applies low-coin safeguard when entering shop with <10 or <15 coins', () => {
    const rng = makeDeterministicRng(13);
    const shop = new ShopSystem(rng);
    const upgrades = new UpgradeSystem(rng);

    const brokeSnap = shop.openShop({
      heroId: 'firefly_weaver',
      heroLevel: 2,
      equippedWeaponId: 'mage_firefly_lantern',
      weaponRefine: 0,
      runCoins: 4,
      hpRatio: 0.8,
      upgradeSystem: upgrades,
      levelUpBanner: null,
    });
    expect(brokeSnap.slots.some((s) => s.price === 0)).toBe(true);

    const lowSnap = shop.openShop({
      heroId: 'feather_ranger',
      heroLevel: 2,
      equippedWeaponId: 'ranger_leaf_bow',
      weaponRefine: 0,
      runCoins: 12,
      hpRatio: 0.4,
      upgradeSystem: upgrades,
      levelUpBanner: null,
    });
    expect(lowSnap.slots.some((s) => s.price <= 10)).toBe(true);
  });

  it('handles slot purchase, prevents double buy, and escalates reroll cost per visit', () => {
    const rng = makeDeterministicRng(99);
    const shop = new ShopSystem(rng);
    const upgrades = new UpgradeSystem(rng);

    const snap = shop.openShop({
      heroId: 'acorn_knight',
      heroLevel: 3,
      equippedWeaponId: 'knight_acorn_blade',
      weaponRefine: 0,
      runCoins: 120,
      hpRatio: 0.85,
      upgradeSystem: upgrades,
      levelUpBanner: null,
    });

    const price1 = snap.slots[1].price;
    expect(shop.buySlot(1, price1 - 1).ok).toBe(false);

    const bought = shop.buySlot(1, 120);
    expect(bought.ok).toBe(true);
    expect(bought.cost).toBe(price1);
    expect(shop.getSnapshot()?.slots[1].sold).toBe(true);

    // Cannot buy sold slot twice
    expect(shop.buySlot(1, 120).ok).toBe(false);

    // Reroll cost escalates: 10 -> 18 -> 26
    expect(computeRerollCost(0)).toBe(10);
    expect(computeRerollCost(1)).toBe(18);
    expect(computeRerollCost(2)).toBe(26);

    const r1 = shop.reroll({
      heroId: 'acorn_knight',
      heroLevel: 3,
      equippedWeaponId: 'knight_acorn_blade',
      weaponRefine: 0,
      runCoins: 50,
      hpRatio: 0.85,
      upgradeSystem: upgrades,
    });
    expect(r1.ok).toBe(true);
    expect(r1.cost).toBe(10);
    expect(shop.getRerollCost()).toBe(18);
  });

  it('scales unbounded hero leveling past Lv.10 without mid-combat MaxHP inflation', () => {
    const lv1 = computeHeroLevelStats(1, 12, 100);
    const lv10 = computeHeroLevelStats(10, 12, 100);
    const lv20 = computeHeroLevelStats(20, 12, 100);

    expect(lv1.atkMult).toBeCloseTo(1.0);
    expect(lv10.atkMult).toBeCloseTo(1.9);
    expect(lv20.atkMult).toBeCloseTo(2.9);
    // V1.3: mid-combat leveling does NOT inflate MaxHP (only intermission Tree Heart Nourishment + Armor does)
    expect(lv20.maxHp).toBe(100);
    expect(lv20.attackCadenceMult).toBeLessThanOrEqual(1.8);
    expect(lv20.critChanceBonus).toBeLessThanOrEqual(0.35);

    expect(computeHoneLevelCost(1)).toBe(25);
    expect(computeHoneLevelCost(10)).toBe(25 + 9 * 12);
    expect(computeHoneLevelCost(20)).toBe(25 + 19 * 12);
  });

  it('matches CN & EN voice commands for buying, rerolling, honing, and continuing', () => {
    const shop = new ShopSystem(makeDeterministicRng(5));
    const upgrades = new UpgradeSystem(makeDeterministicRng(5));
    shop.openShop({
      heroId: 'acorn_knight',
      heroLevel: 2,
      equippedWeaponId: 'knight_acorn_blade',
      weaponRefine: 0,
      runCoins: 100,
      hpRatio: 1,
      upgradeSystem: upgrades,
      levelUpBanner: null,
    });

    expect(shop.matchVoiceAction('买一', 'zh-CN')).toEqual({
      type: 'buy_slot',
      index: 0,
    });
    expect(shop.matchVoiceAction('买第四个', 'zh-CN')).toEqual({
      type: 'buy_slot',
      index: 3,
    });
    expect(shop.matchVoiceAction('刷新货架', 'zh-CN')).toEqual({
      type: 'reroll',
    });
    expect(shop.matchVoiceAction('磨砺升级', 'zh-CN')).toEqual({
      type: 'hone_level',
    });
    expect(shop.matchVoiceAction('继续战斗', 'zh-CN')).toEqual({
      type: 'close',
    });

    expect(shop.matchVoiceAction('buy 2', 'en-US')).toEqual({
      type: 'buy_slot',
      index: 1,
    });
    expect(shop.matchVoiceAction('reroll', 'en-US')).toEqual({
      type: 'reroll',
    });
    expect(shop.matchVoiceAction('level up', 'en-US')).toEqual({
      type: 'hone_level',
    });
    expect(shop.matchVoiceAction('continue', 'en-US')).toEqual({
      type: 'close',
    });
  });

  it('registers all 27 ecological monsters and all 18 bespoke class weapons', () => {
    expect(Object.keys(MONSTER_CONFIGS)).toHaveLength(27);
    for (const cfg of Object.values(MONSTER_CONFIGS)) {
      expect(cfg.maxHp).toBeGreaterThan(0);
      expect(cfg.moveSpeed).toBeGreaterThan(0);
      expect(cfg.coins).toBeGreaterThan(0);
    }

    expect(WEAPON_DEFS).toHaveLength(18);
    expect(getWeaponsForHero('acorn_knight')).toHaveLength(6);
    expect(getWeaponsForHero('firefly_weaver')).toHaveLength(6);
    expect(getWeaponsForHero('feather_ranger')).toHaveLength(6);
  });
});
