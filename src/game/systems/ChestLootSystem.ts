import { getDifficultyPreset } from '@/config/difficulty';
import { UPGRADE_DEFS } from '@/config/upgrades';
import {
  WEAPON_RARITY_META,
  getWeaponDef,
  getWeaponsForHero,
} from '@/config/weapons';
import type {
  ChestLootItem,
  DifficultyId,
  HeroId,
  UltimateCardKind,
  UpgradeId,
  WeaponId,
} from '@/game/core/types';

export interface RollChestLootParams {
  heroId: HeroId;
  currentWeaponId: WeaponId;
  weaponRefine: number;
  ownedUpgrades: Partial<Record<UpgradeId, number>>;
  currentCardCount: number;
  difficulty: DifficultyId;
  wave: number;
}

const CARD_SPECS: readonly {
  kind: UltimateCardKind;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  iconPath: string;
  accentHex: string;
}[] = [
  {
    kind: 'meteor',
    nameZh: '逻辑陨石卡',
    nameEn: 'Logic Meteor',
    descZh: '按 1-3 释放全屏巨型橡果陨石，瞬间清场并造成巨额爆发',
    descEn:
      'Press 1–3 to drop a colossal Logic Meteor for massive screen-wide AoE burst',
    iconPath: '/assets/ui/card_meteor.png',
    accentHex: '#FFD166',
  },
  {
    kind: 'storm',
    nameZh: '言灵风暴卡',
    nameEn: 'Word Storm',
    descZh: '召唤 3 道落叶旋风绕身 6 秒，绞杀近身怪并自动吸金',
    descEn:
      'Summons 3 orbiting Word Cyclones for 6s, shredding foes & pulling gold',
    iconPath: '/assets/ui/card_storm.png',
    accentHex: '#B5CF6A',
  },
  {
    kind: 'frost',
    nameZh: '霜露冻结卡',
    nameEn: 'Frost Dew',
    descZh: '冻结全场敌人 4 秒并立刻回满灵感蓄力槽',
    descEn:
      'Freezes all enemies for 4s and instantly refills your Inspiration gauge',
    iconPath: '/assets/ui/card_frost.png',
    accentHex: '#A9D8EC',
  },
];

let chestLootUid = 1;

function pickWeighted<T>(items: readonly { item: T; weight: number }[]): T | null {
  const valid = items.filter((e) => e.weight > 0);
  if (valid.length === 0) return null;
  const total = valid.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < valid.length; i++) {
    r -= valid[i].weight;
    if (r <= 0) return valid[i].item;
  }
  return valid[valid.length - 1].item;
}

/**
 * Rolls 1..3 randomized rewards (weapons / weapon refine / buffs / ultimate cards)
 * for the intermission Treasure Chest using weighted probabilities where
 * 1 item is most common and 3 items is the rarest jackpot!
 */
export function rollChestLootCount(difficulty: DifficultyId): 1 | 2 | 3 {
  const [w1, w2, w3] = getDifficultyPreset(difficulty).chestDropWeights;
  const total = Math.max(1, w1 + w2 + w3);
  const r = Math.random() * total;
  if (r < w1) return 1;
  if (r < w1 + w2) return 2;
  return 3;
}

export function rollChestLoot(params: RollChestLootParams): ChestLootItem[] {
  const diff = getDifficultyPreset(params.difficulty);
  const targetCount = rollChestLootCount(params.difficulty);

  const loot: ChestLootItem[] = [];
  const usedUpgradeIds = new Set<UpgradeId>();
  let rolledWeapon = false;
  let rolledCard = false;

  const rollWeaponItem = (): ChestLootItem => {
    const heroWeapons = getWeaponsForHero(params.heroId);
    const curDef = getWeaponDef(params.currentWeaponId);
    const candidates = heroWeapons.filter(
      (w) => w.id !== params.currentWeaponId && w.rarity !== 'common'
    );

    const rarityRank: Record<string, number> = {
      common: 0,
      rare: 1,
      epic: 2,
      legendary: 3,
    };
    const curRank = rarityRank[curDef.rarity] ?? 0;

    // If player already holds an epic/legendary weapon, 40% chance to refine it +1 instead
    const preferRefine = curRank >= 2 && Math.random() < 0.42;

    if (!preferRefine && candidates.length > 0) {
      const weighted = candidates.map((w) => {
        let weight = 10;
        if (w.rarity === 'rare') {
          weight = params.wave <= 2 ? 16 : 9;
        } else if (w.rarity === 'epic') {
          weight = (params.wave >= 2 ? 12 : 5) * diff.chestRareBoost;
        } else if (w.rarity === 'legendary') {
          weight = (params.wave >= 3 ? 9 : 2.5) * diff.chestRareBoost;
        }
        // Favor upgrades over downgrades
        if ((rarityRank[w.rarity] ?? 0) > curRank) {
          weight *= 1.65;
        }
        return { item: w, weight };
      });

      const picked = pickWeighted(weighted);
      if (picked) {
        const rm = WEAPON_RARITY_META[picked.rarity];
        return {
          id: `loot_wpn_${chestLootUid++}`,
          kind: 'weapon',
          rarity: picked.rarity,
          nameZh: picked.nameZh,
          nameEn: picked.nameEn,
          tagZh: `新武器 · ${picked.vfxTagZh}`,
          tagEn: `New Weapon · ${picked.vfxTagEn}`,
          descZh: picked.descriptionZh,
          descEn: picked.descriptionEn,
          iconPath: picked.iconPath,
          accentHex: rm.borderHex,
          weaponId: picked.id,
        };
      }
    }

    const rm = WEAPON_RARITY_META[curDef.rarity];
    return {
      id: `loot_ref_${chestLootUid++}`,
      kind: 'weapon_refine',
      rarity: curDef.rarity,
      nameZh: `${curDef.nameZh} +${params.weaponRefine + 1}`,
      nameEn: `${curDef.nameEn} +${params.weaponRefine + 1}`,
      tagZh: '武器精炼 +18% 伤害',
      tagEn: 'Weapon Refine +18% DMG',
      descZh: `强化当前武器倍率与特效规模至 +${params.weaponRefine + 1}`,
      descEn: `Boosts current weapon damage & VFX scale to +${params.weaponRefine + 1}`,
      iconPath: curDef.iconPath,
      accentHex: rm.borderHex,
      weaponId: curDef.id,
    };
  };

  const rollUpgradeItem = (): ChestLootItem | null => {
    const eligible = UPGRADE_DEFS.filter((u) => {
      if (u.id === 'breathless_chant') return false;
      if (usedUpgradeIds.has(u.id)) return false;
      const curStacks = params.ownedUpgrades[u.id] ?? 0;
      return curStacks < u.maxStacks;
    });
    if (eligible.length === 0) return null;
    const picked = eligible[Math.floor(Math.random() * eligible.length)];
    usedUpgradeIds.add(picked.id);
    const nextStacks = (params.ownedUpgrades[picked.id] ?? 0) + 1;
    return {
      id: `loot_upg_${chestLootUid++}`,
      kind: 'upgrade',
      rarity: nextStacks >= picked.maxStacks ? 'epic' : 'rare',
      nameZh: picked.nameZh,
      nameEn: picked.nameEn,
      tagZh: `强化 Buff (${nextStacks}/${picked.maxStacks})`,
      tagEn: `Combat Buff (${nextStacks}/${picked.maxStacks})`,
      descZh: picked.descZh,
      descEn: picked.descEn,
      iconPath: picked.iconPath,
      accentHex: picked.accentHex,
      upgradeId: picked.id,
    };
  };

  const rollCardItem = (): ChestLootItem | null => {
    if (params.currentCardCount >= 3) return null;
    const picked = CARD_SPECS[Math.floor(Math.random() * CARD_SPECS.length)];
    return {
      id: `loot_card_${chestLootUid++}`,
      kind: 'card',
      rarity: 'epic',
      nameZh: picked.nameZh,
      nameEn: picked.nameEn,
      tagZh: '主动大招卡',
      tagEn: 'Ultimate Card',
      descZh: picked.descZh,
      descEn: picked.descEn,
      iconPath: picked.iconPath,
      accentHex: picked.accentHex,
      cardKind: picked.kind,
    };
  };

  // Slot mix: always include a high chance of weapon/refine + buff + card/extra buff
  for (let i = 0; i < targetCount; i++) {
    if (i === 0) {
      // First item: 75% weapon/refine, 25% buff
      if (!rolledWeapon && Math.random() < 0.78) {
        rolledWeapon = true;
        loot.push(rollWeaponItem());
        continue;
      }
      const upg = rollUpgradeItem();
      if (upg) {
        loot.push(upg);
        continue;
      }
    }

    if (i === 1) {
      const upg = rollUpgradeItem();
      if (upg) {
        loot.push(upg);
        continue;
      }
    }

    // Slot 2+ or fallback: card if room (60%), else weapon if not rolled, else buff
    if (!rolledCard && params.currentCardCount < 3 && Math.random() < 0.65) {
      const card = rollCardItem();
      if (card) {
        rolledCard = true;
        loot.push(card);
        continue;
      }
    }

    if (!rolledWeapon) {
      rolledWeapon = true;
      loot.push(rollWeaponItem());
      continue;
    }

    const extraUpg = rollUpgradeItem();
    if (extraUpg) {
      loot.push(extraUpg);
    } else {
      loot.push(rollWeaponItem());
    }
  }

  return loot;
}
