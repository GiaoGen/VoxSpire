import { describe, expect, it } from 'vitest';
import {
  computeGearItemLevel,
  computeGearPower,
  computeGearPrice,
  GEAR_RARITY_META,
  GEAR_RARITY_ORDER,
  GEAR_SLOT_META,
  generateGearItem,
  getGearRarityWeights,
  getRarityRank,
  rollGearRarity,
} from '@/config/equipment';
import type { GearItem, GearRarity, GearSlot } from '@/game/core/types';
import {
  ARMOR_DR_CAP,
  BLACKSMITH_DURATION_SEC,
  computeArmorDamageReduction,
  computeBlacksmithRerollCost,
  EquipmentSystem,
} from '@/game/systems/EquipmentSystem';

function makeDeterministicRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Equipment Config (src/config/equipment.ts)', () => {
  it('defines exact 5-tier rarity multipliers, price coefficients, and 4 gear slots', () => {
    expect(GEAR_RARITY_ORDER).toEqual([
      'common',
      'rare',
      'epic',
      'legendary',
      'mythic',
    ]);
    expect(GEAR_RARITY_META.common.statMult).toBe(1.0);
    expect(GEAR_RARITY_META.rare.statMult).toBe(1.35);
    expect(GEAR_RARITY_META.epic.statMult).toBe(1.75);
    expect(GEAR_RARITY_META.legendary.statMult).toBe(2.25);
    expect(GEAR_RARITY_META.mythic.statMult).toBe(2.85);

    expect(GEAR_RARITY_META.common.priceMult).toBe(0.7);
    expect(GEAR_RARITY_META.rare.priceMult).toBe(1.0);
    expect(GEAR_RARITY_META.epic.priceMult).toBe(1.35);
    expect(GEAR_RARITY_META.legendary.priceMult).toBe(1.8);
    expect(GEAR_RARITY_META.mythic.priceMult).toBe(2.35);

    expect(GEAR_SLOT_META.armor.iconPath).toBe('/assets/ui/gear_armor.png');
    expect(GEAR_SLOT_META.boots.iconPath).toBe('/assets/ui/gear_boots.png');
    expect(GEAR_SLOT_META.ring.iconPath).toBe('/assets/ui/gear_ring.png');
    expect(GEAR_SLOT_META.amulet.iconPath).toBe('/assets/ui/gear_amulet.png');
  });

  it('phases out common gear by W6 and eliminates common & rare gear at W12+', () => {
    expect(getGearRarityWeights(3, 'standard')).toEqual([25, 55, 18, 2, 0]);
    expect(getGearRarityWeights(6, 'standard')).toEqual([0, 35, 45, 18, 2]);
    expect(getGearRarityWeights(8, 'standard')).toEqual([0, 10, 45, 35, 10]);
    expect(getGearRarityWeights(9, 'standard')).toEqual([0, 10, 45, 35, 10]);
    expect(getGearRarityWeights(12, 'standard')).toEqual([0, 0, 25, 50, 25]);

    const rng = makeDeterministicRng(101);
    for (let i = 0; i < 400; i++) {
      const r6 = rollGearRarity(6, 'standard', rng);
      expect(r6).not.toBe('common');

      const r12 = rollGearRarity(12, 'standard', rng);
      expect(r12).not.toBe('common');
      expect(r12).not.toBe('rare');

      const r12Hyper = rollGearRarity(12, 'hyper', rng);
      expect(r12Hyper).not.toBe('common');
      expect(r12Hyper).not.toBe('rare');
    }

    // Hyper tilts distribution toward higher rarities compared to standard
    const stdRng = makeDeterministicRng(777);
    const hypRng = makeDeterministicRng(777);
    let stdHigh = 0;
    let hypHigh = 0;
    for (let i = 0; i < 1000; i++) {
      if (getRarityRank(rollGearRarity(9, 'standard', stdRng)) >= 3) stdHigh++;
      if (getRarityRank(rollGearRarity(9, 'hyper', hypRng)) >= 3) hypHigh++;
    }
    expect(hypHigh).toBeGreaterThan(stdHigh);
  });

  it('generates biome-flavored items with +15% stat tilt, affixes for rare+, and exact pricing formula', () => {
    const commonItem = generateGearItem({
      slot: 'armor',
      completedWave: 3,
      difficulty: 'standard',
      biomeId: 'thorn_hive',
      rng: () => 0.01, // rolls common at W3
    });
    expect(commonItem.rarity).toBe('common');
    expect(commonItem.affix).toBeUndefined();
    expect(commonItem.price).toBe(Math.round((48 + 3 * 18) * 0.7));
    expect(commonItem.biomeFlavor).toBe('thorn_hive');
    expect(commonItem.nameZh).toMatch(/(琥珀|荆棘)/);

    const cloudBoots = generateGearItem({
      slot: 'boots',
      completedWave: 6,
      difficulty: 'standard',
      biomeId: 'cloudtop_aerie',
      minRarity: 'epic',
      rng: () => 0.5,
    });
    const neutralBoots = generateGearItem({
      slot: 'boots',
      completedWave: 6,
      difficulty: 'standard',
      minRarity: 'epic',
      rng: () => 0.5,
    });
    expect(cloudBoots.affix).toBeDefined();
    expect(cloudBoots.nameZh).toMatch(/(云羽|苍穹)/);
    expect(cloudBoots.stats.moveSpeedPct!).toBeGreaterThan(
      neutralBoots.stats.moveSpeedPct!
    );
    expect(cloudBoots.price).toBe(
      computeGearPrice(6, cloudBoots.rarity)
    );

    // Hyper gets higher item level
    expect(computeGearItemLevel(6, 'hyper')).toBeGreaterThan(
      computeGearItemLevel(6, 'standard')
    );

    const sporeAmulet = generateGearItem({
      slot: 'amulet',
      completedWave: 9,
      difficulty: 'standard',
      biomeId: 'spore_cavern',
      minRarity: 'legendary',
      rng: () => 0.2,
    });
    expect(sporeAmulet.nameZh).toMatch(/(荧光|孢灵)/);
    expect(sporeAmulet.affix).toBeDefined();
  });
});

describe('EquipmentSystem (src/game/systems/EquipmentSystem.ts)', () => {
  it('opens blacksmith with 3 distinct slots, 10s timer, wave-scaled reroll cost, and wave rarity guarantee', () => {
    const sys = new EquipmentSystem(makeDeterministicRng(17));
    const w3 = sys.openBlacksmith({
      completedWave: 3,
      difficulty: 'standard',
      biomeId: 'thorn_hive',
      runCoins: 300,
    });
    expect(w3.offers).toHaveLength(3);
    expect(new Set(w3.offers.map((o) => o.item.slot)).size).toBe(3);
    expect(w3.remainingSec).toBe(BLACKSMITH_DURATION_SEC);
    expect(w3.rerollCost).toBe(computeBlacksmithRerollCost(3));
    expect(w3.rerollCost).toBe(32);
    expect(w3.autoBuyEnabled).toBe(true);
    expect(
      w3.offers.some((o) => getRarityRank(o.item.rarity) >= getRarityRank('rare'))
    ).toBe(true);

    // W6 guarantees >=1 epic and zero common
    const w6 = sys.openBlacksmith({
      completedWave: 6,
      difficulty: 'standard',
      biomeId: 'spore_cavern',
      runCoins: 500,
    });
    expect(w6.offers.every((o) => o.item.rarity !== 'common')).toBe(true);
    expect(
      w6.offers.some((o) => getRarityRank(o.item.rarity) >= getRarityRank('epic'))
    ).toBe(true);

    // W8 guarantees >=1 legendary
    const w8 = sys.openBlacksmith({
      completedWave: 8,
      difficulty: 'standard',
      biomeId: 'cloudtop_aerie',
      runCoins: 800,
    });
    expect(
      w8.offers.some(
        (o) => getRarityRank(o.item.rarity) >= getRarityRank('legendary')
      )
    ).toBe(true);
  });

  it('enforces anti-downgrade forge/upgrade so at least 2 of 3 offers are positive upgrades', () => {
    const sys = new EquipmentSystem(makeDeterministicRng(88));
    // Equip solid W6 epic gear in all 4 slots
    const slots: GearSlot[] = ['armor', 'boots', 'ring', 'amulet'];
    for (const slot of slots) {
      const gear = generateGearItem({
        slot,
        completedWave: 6,
        difficulty: 'standard',
        minRarity: 'epic',
        rng: makeDeterministicRng(200 + slots.indexOf(slot)),
      });
      sys.equipItem(gear);
    }

    // Open blacksmith at W6 again across multiple seeds: at least 2 offers must strictly beat equipped gear
    for (let seed = 1; seed <= 12; seed++) {
      const testSys = new EquipmentSystem(makeDeterministicRng(seed));
      for (const slot of slots) {
        testSys.equipItem(sys.getEquippedInSlot(slot)!);
      }
      const snap = testSys.openBlacksmith({
        completedWave: 6,
        difficulty: 'standard',
        biomeId: 'thorn_hive',
        runCoins: 1000,
      });
      const positiveCount = snap.offers.filter((o) => o.powerDelta > 0).length;
      expect(positiveCount).toBeGreaterThanOrEqual(2);
    }
  });

  it('computes 30% trade-in refund, readable statDiffs, and accurate maxHpDelta on replacement', () => {
    const sys = new EquipmentSystem(makeDeterministicRng(55));
    const oldBoots: GearItem = {
      id: 'old_boots',
      slot: 'boots',
      rarity: 'common',
      itemLevel: 2,
      nameZh: '旧战靴',
      nameEn: 'Old Boots',
      iconPath: '/assets/ui/gear_boots.png',
      stats: { moveSpeedPct: 0.12, dodgeAgilityPct: 0.1 },
      gearPower: 60,
      price: 100,
    };
    const oldArmor: GearItem = {
      id: 'old_armor',
      slot: 'armor',
      rarity: 'common',
      itemLevel: 2,
      nameZh: '旧护甲',
      nameEn: 'Old Armor',
      iconPath: '/assets/ui/gear_armor.png',
      stats: { armor: 8, maxHpBonus: 12 },
      gearPower: 55,
      price: 100,
    };
    sys.equipItem(oldBoots);
    sys.equipItem(oldArmor);

    const snap = sys.openBlacksmith({
      completedWave: 6,
      difficulty: 'standard',
      biomeId: 'cloudtop_aerie',
      runCoins: 999,
    });

    const bootsOffer = snap.offers.find((o) => o.item.slot === 'boots');
    if (bootsOffer) {
      expect(bootsOffer.tradeInRefund).toBe(30);
      expect(bootsOffer.netPrice).toBe(bootsOffer.item.price - 30);
      const speedDiff = bootsOffer.statDiffs.find((d) => d.label === 'Move Spd');
      expect(speedDiff).toBeDefined();
      expect(speedDiff!.deltaText).toMatch(/^\+12% → \+\d+%$/);
      expect(speedDiff!.positive).toBe(true);
    }

    const armorOffer = snap.offers.find((o) => o.item.slot === 'armor');
    expect(armorOffer).toBeDefined();
    expect(armorOffer!.tradeInRefund).toBe(30);
    expect(armorOffer!.netPrice).toBe(armorOffer!.item.price - 30);

    const expectedMaxHpDelta = (armorOffer!.item.stats.maxHpBonus ?? 0) - 12;
    const bought = sys.buyOffer(armorOffer!.slotIndex, 999);
    expect(bought.ok).toBe(true);
    expect(bought.netCost).toBe(armorOffer!.netPrice);
    expect(bought.maxHpDelta).toBe(expectedMaxHpDelta);
    expect(sys.getEquippedInSlot('armor')?.id).toBe(armorOffer!.item.id);
    // Double purchase prevented
    expect(sys.buyOffer(armorOffer!.slotIndex, 999).ok).toBe(false);
  });

  it('applies apprentice low-coin discount (floor(coins * 0.85), or FREE at W3 when <25g)', () => {
    const sys = new EquipmentSystem(makeDeterministicRng(31));

    // W3 with <25g -> cheapest becomes FREE (0g)
    const w3Broke = sys.openBlacksmith({
      completedWave: 3,
      difficulty: 'standard',
      runCoins: 20,
    });
    const freeOffer = w3Broke.offers.find((o) => o.discounted);
    expect(freeOffer).toBeDefined();
    expect(freeOffer!.netPrice).toBe(0);

    // W6 with 40g (< cheapest netPrice) -> cheapest discounted to floor(40 * 0.85) = 34g
    const w6Poor = sys.openBlacksmith({
      completedWave: 6,
      difficulty: 'standard',
      runCoins: 40,
    });
    const discOffer = w6Poor.offers.find((o) => o.discounted);
    expect(discOffer).toBeDefined();
    expect(discOffer!.netPrice).toBe(Math.floor(40 * 0.85));
  });

  it('caps nonlinear armor damage reduction at 55% and aggregates all gear stats & affixes', () => {
    expect(computeArmorDamageReduction(0)).toBe(0);
    expect(computeArmorDamageReduction(40)).toBeCloseTo(0.5, 5);
    expect(computeArmorDamageReduction(1000)).toBe(ARMOR_DR_CAP);

    const sys = new EquipmentSystem(makeDeterministicRng(12));
    sys.equipItem({
      id: 'mega_armor',
      slot: 'armor',
      rarity: 'mythic',
      itemLevel: 15,
      nameZh: '神话铁壁',
      nameEn: 'Mythic Wall',
      iconPath: '/assets/ui/gear_armor.png',
      stats: { armor: 200, maxHpBonus: 80 },
      affix: { id: 'thorns_wave', labelZh: '荆棘震波', value: 65 },
      gearPower: 900,
      price: 500,
    });
    sys.equipItem({
      id: 'mega_ring',
      slot: 'ring',
      rarity: 'legendary',
      itemLevel: 12,
      nameZh: '传说徽戒',
      nameEn: 'Legend Ring',
      iconPath: '/assets/ui/gear_ring.png',
      stats: { atkPct: 0.35, critChance: 0.2, fireRatePct: 0.22 },
      affix: { id: 'fever_extend', labelZh: '沸腾延烧', value: 2.7 },
      gearPower: 600,
      price: 400,
    });

    const bonuses = sys.getBonuses();
    expect(bonuses.armor).toBe(200);
    expect(bonuses.damageReduction).toBe(0.55);
    expect(bonuses.maxHpBonus).toBe(80);
    expect(bonuses.atkPct).toBeCloseTo(0.35, 5);
    expect(bonuses.critChance).toBeCloseTo(0.2, 5);
    expect(bonuses.fireRatePct).toBeCloseTo(0.22, 5);
    expect(bonuses.thornsWaveDamage).toBe(65);
    expect(bonuses.feverExtendSec).toBeCloseTo(2.7, 5);
  });

  it('autoBuyBestOffer picks highest positive powerDelta within budget and NEVER buys downgrades', () => {
    const sys = new EquipmentSystem(makeDeterministicRng(77));
    const snap = sys.openBlacksmith({
      completedWave: 3,
      difficulty: 'standard',
      runCoins: 500,
    });

    // Determine expected best affordable positive offer
    const expectedBest = [...snap.offers]
      .filter((o) => o.powerDelta > 0 && o.netPrice <= 500)
      .sort((a, b) => b.powerDelta - a.powerDelta)[0];

    const autoRes = sys.autoBuyBestOffer(500);
    expect(autoRes.ok).toBe(true);
    expect(autoRes.slotIndex).toBe(expectedBest.slotIndex);
    expect(sys.getSnapshot()?.lastAutoBoughtName).toBe(expectedBest.item.nameEn);
    // Won't auto-buy a second time in the same visit
    expect(sys.autoBuyBestOffer(500).ok).toBe(false);

    // Explicit zh-CN locale stores localized Chinese auto-bought name & stat labels
    const zhSys = new EquipmentSystem(makeDeterministicRng(77));
    const zhSnap = zhSys.openBlacksmith({
      completedWave: 3,
      difficulty: 'standard',
      runCoins: 500,
      locale: 'zh-CN',
    });
    const zhBest = [...zhSnap.offers]
      .filter((o) => o.powerDelta > 0 && o.netPrice <= 500)
      .sort((a, b) => b.powerDelta - a.powerDelta)[0];
    expect(zhSys.autoBuyBestOffer(500).ok).toBe(true);
    expect(zhSys.getSnapshot()?.lastAutoBoughtName).toBe(zhBest.item.nameZh);

    // Now test NEVER buying a downgrade: equip god-tier items in all 4 slots
    const godSys = new EquipmentSystem(makeDeterministicRng(99));
    const slots: GearSlot[] = ['armor', 'boots', 'ring', 'amulet'];
    for (const slot of slots) {
      godSys.equipItem({
        id: `god_${slot}`,
        slot,
        rarity: 'mythic' as GearRarity,
        itemLevel: 99,
        nameZh: `创世${slot}`,
        nameEn: `God ${slot}`,
        iconPath: `/assets/ui/gear_${slot}.png`,
        stats: { armor: 999, maxHpBonus: 999, atkPct: 5 },
        gearPower: 99999,
        price: 9999,
      });
    }
    const godSnap = godSys.openBlacksmith({
      completedWave: 3,
      difficulty: 'standard',
      runCoins: 99999,
    });
    expect(godSnap.offers.every((o) => o.powerDelta <= 0)).toBe(true);
    const noDowngrade = godSys.autoBuyBestOffer(99999);
    expect(noDowngrade.ok).toBe(false);
    expect(noDowngrade.item).toBeNull();
    expect(godSys.getEquippedInSlot('armor')?.id).toBe('god_armor');
  });

  it('supports single low-cost reroll per visit and CN/EN voice commands', () => {
    const sys = new EquipmentSystem(makeDeterministicRng(64));
    const snap = sys.openBlacksmith({
      completedWave: 6,
      difficulty: 'standard',
      biomeId: 'spore_cavern',
      runCoins: 500,
    });

    // Voice commands: ordinal buy, slot keyword buy, reroll, skip
    expect(sys.matchVoiceCommand('买一', 'zh-CN')).toEqual({
      type: 'buy',
      slotIndex: 0,
    });
    expect(sys.matchVoiceCommand('买第二个', 'zh-CN')).toEqual({
      type: 'buy',
      slotIndex: 1,
    });
    expect(sys.matchVoiceCommand('买三', 'zh-CN')).toEqual({
      type: 'buy',
      slotIndex: 2,
    });
    expect(sys.matchVoiceCommand('buy 2', 'en-US')).toEqual({
      type: 'buy',
      slotIndex: 1,
    });
    expect(sys.matchVoiceCommand('刷新货架', 'zh-CN')).toEqual({
      type: 'reroll',
    });
    expect(sys.matchVoiceCommand('reroll', 'en-US')).toEqual({
      type: 'reroll',
    });
    expect(sys.matchVoiceCommand('跳过', 'zh-CN')).toEqual({ type: 'skip' });
    expect(sys.matchVoiceCommand('skip', 'en-US')).toEqual({ type: 'skip' });

    // Match by slot keyword for whichever slots are currently offered
    const slotKeywords: Record<GearSlot, { zh: string; en: string }> = {
      armor: { zh: '买护甲', en: 'buy armor' },
      boots: { zh: '买靴子', en: 'buy boots' },
      ring: { zh: '买戒指', en: 'buy ring' },
      amulet: { zh: '买护符', en: 'buy amulet' },
    };
    for (const offer of snap.offers) {
      const kw = slotKeywords[offer.item.slot];
      expect(sys.matchVoiceCommand(kw.zh, 'zh-CN')).toEqual({
        type: 'buy',
        slotIndex: offer.slotIndex,
      });
      expect(sys.matchVoiceCommand(kw.en, 'en-US')).toEqual({
        type: 'buy',
        slotIndex: offer.slotIndex,
      });
    }

    // Reroll works once at 20 + wave * 4 = 44g, then blocks second reroll
    const r1 = sys.rerollOffers({ runCoins: 500 });
    expect(r1.ok).toBe(true);
    expect(r1.cost).toBe(44);
    expect(r1.snapshot?.rerollUsed).toBe(true);

    const r2 = sys.rerollOffers({ runCoins: 500 });
    expect(r2.ok).toBe(false);

    // Timer tick expires cleanly at 10s
    expect(sys.tickBlacksmith(4.5)).toEqual({
      expired: false,
      remainingSec: 5.5,
    });
    expect(sys.tickBlacksmith(6.0)).toEqual({
      expired: true,
      remainingSec: 0,
    });

    // computeGearPower sanity check
    expect(
      computeGearPower({ armor: 20, maxHpBonus: 30 }, 'epic', 6)
    ).toBeGreaterThan(
      computeGearPower({ armor: 10, maxHpBonus: 15 }, 'common', 3)
    );
  });
});
