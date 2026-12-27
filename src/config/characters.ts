import type { HeroConfig, HeroId, WeaponTier } from '@/game/core/types';

/**
 * Blacksmith weapon progression damage multipliers (v3 §4.9: 1.12^(lv-1)).
 * Tier 1 = Lv.1 (1.00), Tier 3 = Lv.3 (1.25), Tier 5 = Lv.5 (1.57).
 */
export const WEAPON_TIER_MULTIPLIERS: Record<WeaponTier, number> = {
  1: 1.0,
  3: 1.25,
  5: 1.57,
};

export const HERO_CONFIGS: Record<HeroId, HeroConfig> = {
  acorn_knight: {
    id: 'acorn_knight',
    name: '橡果骑士',
    nameEn: 'Acorn Knight',
    title: '剑斩护卫',
    maxHp: 120,
    baseAtk: 18,
    moveSpeed: 76,
    voiceBoltRateCap: 4,
    accentHex: '#93BCE6',
    weaponOffset: [10, -10],
    passiveName: '厚积薄发',
    passiveDesc: '高密度暴击时回复 5 HP',
    weaponTextures: {
      1: 'weapons/acorn_sword',
      3: 'weapons/acorn_sword_lv3',
      5: 'weapons/acorn_sword_lv5',
    },
    weaponNames: {
      1: 'Lv.1 木质符文剑',
      3: 'Lv.3 琥珀符文阔剑',
      5: 'Lv.5 圣树光刃',
    },
  },
  firefly_weaver: {
    id: 'firefly_weaver',
    name: '萤火织者',
    nameEn: 'Firefly Weaver',
    title: '星爆法师',
    maxHp: 80,
    baseAtk: 16,
    moveSpeed: 80,
    voiceBoltRateCap: 6,
    accentHex: '#C9A2E0',
    weaponOffset: [11, -11],
    passiveName: '妙语连珠',
    passiveDesc: 'Wow 奖励的 Buff 持续时间与大招伤害 +35%',
    weaponTextures: {
      1: 'weapons/firefly_staff',
      3: 'weapons/firefly_staff_lv3',
      5: 'weapons/firefly_staff_lv5',
    },
    weaponNames: {
      1: 'Lv.1 萤火灯笼杖',
      3: 'Lv.3 辉光双灯法杖',
      5: 'Lv.5 星树圣杖',
    },
  },
  feather_ranger: {
    id: 'feather_ranger',
    name: '羽叶游侠',
    nameEn: 'Feather Ranger',
    title: '穿云射手',
    maxHp: 100,
    baseAtk: 15,
    moveSpeed: 88,
    voiceBoltRateCap: 7,
    accentHex: '#E39256',
    weaponOffset: [11, -12],
    passiveName: '唇枪舌剑',
    passiveDesc: '每句有效发言 +1 连击层，满 5 层射出贯屏金羽重箭（3× BaseAtk）',
    weaponTextures: {
      1: 'weapons/leaf_bow',
      3: 'weapons/leaf_bow_lv3',
      5: 'weapons/leaf_bow_lv5',
    },
    weaponNames: {
      1: 'Lv.1 古木叶片长弓',
      3: 'Lv.3 疾风双翼猎弓',
      5: 'Lv.5 曜金穿云神弓',
    },
  },
};

export const HERO_LIST: readonly HeroConfig[] = [
  HERO_CONFIGS.acorn_knight,
  HERO_CONFIGS.firefly_weaver,
  HERO_CONFIGS.feather_ranger,
];
