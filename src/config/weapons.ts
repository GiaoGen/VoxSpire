import type { HeroId, WeaponId, WeaponRarity } from '@/game/core/types';

export type WeaponArchetype =
  | 'melee_cleave'
  | 'melee_heavy_flame'
  | 'melee_bleed_saw'
  | 'melee_chain_lightning'
  | 'melee_cross_wave'
  | 'melee_dragon_wave'
  | 'mage_homing_orb'
  | 'mage_frost_ring'
  | 'mage_thunder_pillar'
  | 'mage_void_helix'
  | 'mage_prism_split'
  | 'mage_rune_meteor'
  | 'ranger_pierce_arrow'
  | 'ranger_spread_bolt'
  | 'ranger_aoe_bomb'
  | 'ranger_rail_beam'
  | 'ranger_boomerang'
  | 'ranger_arrow_rain';

export interface WeaponDef {
  readonly id: WeaponId;
  readonly heroId: HeroId;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly rarity: WeaponRarity;
  readonly shopPrice: number;
  readonly textureKey: string;
  readonly iconPath: string;
  readonly anchor: readonly [number, number];
  readonly damageMult: number;
  readonly archetype: WeaponArchetype;
  readonly vfxTagZh: string;
  readonly vfxTagEn: string;
  readonly descriptionZh: string;
  readonly descriptionEn: string;
  readonly accentHex: string;
}

export const WEAPON_RARITY_META: Readonly<
  Record<
    WeaponRarity,
    { labelZh: string; labelEn: string; borderHex: string; bgHex: string; textHex: string }
  >
> = {
  common: {
    labelZh: '普通',
    labelEn: 'COMMON',
    borderHex: '#86AE4C',
    bgHex: '#1E3A2A',
    textHex: '#B5CF6A',
  },
  rare: {
    labelZh: '稀有',
    labelEn: 'RARE',
    borderHex: '#5F94B8',
    bgHex: '#253C4F',
    textHex: '#A9D8EC',
  },
  epic: {
    labelZh: '史诗',
    labelEn: 'EPIC',
    borderHex: '#C9A2E0',
    bgHex: '#3A2540',
    textHex: '#EBD8F8',
  },
  legendary: {
    labelZh: '传说',
    labelEn: 'LEGENDARY',
    borderHex: '#FFD166',
    bgHex: '#3E2A20',
    textHex: '#FFD166',
  },
};

export const WEAPON_DEFS: readonly WeaponDef[] = [
  // ===================== ACORN KNIGHT (6) =====================
  {
    id: 'knight_acorn_blade',
    heroId: 'acorn_knight',
    nameZh: '橡果符文剑',
    nameEn: 'Acorn Rune Blade',
    rarity: 'common',
    shopPrice: 0,
    textureKey: 'weapons/knight_acorn_blade',
    iconPath: '/assets/weapons/knight_acorn_blade.png',
    anchor: [0.22, 0.5],
    damageMult: 1.0,
    archetype: 'melee_cleave',
    vfxTagZh: '月牙剑气',
    vfxTagEn: 'Crescent Wave',
    descriptionZh: '经典正反手扇形剑斩与翠金月牙剑气',
    descriptionEn: 'Classic alternating sword cleave with emerald crescent wave',
    accentHex: '#86AE4C',
  },
  {
    id: 'knight_amber_greatsword',
    heroId: 'acorn_knight',
    nameZh: '琥珀烈焰巨剑',
    nameEn: 'Amber Flame Greatsword',
    rarity: 'rare',
    shopPrice: 35,
    textureKey: 'weapons/knight_amber_greatsword',
    iconPath: '/assets/weapons/knight_amber_greatsword.png',
    anchor: [0.2, 0.5],
    damageMult: 1.25,
    archetype: 'melee_heavy_flame',
    vfxTagZh: '烈焰宽斩',
    vfxTagEn: 'Flame Cleave',
    descriptionZh: '宽幅 150° 烈焰重斩，伤害 ×1.25 并附带强击退',
    descriptionEn: 'Wide 150° flame greatsword cleave with 1.25x damage & heavy knockback',
    accentHex: '#F5A84A',
  },
  {
    id: 'knight_thorn_chainsaw',
    heroId: 'acorn_knight',
    nameZh: '荆棘链锯刃',
    nameEn: 'Thorn Chainsaw Blade',
    rarity: 'rare',
    shopPrice: 40,
    textureKey: 'weapons/knight_thorn_chainsaw',
    iconPath: '/assets/weapons/knight_thorn_chainsaw.png',
    anchor: [0.2, 0.5],
    damageMult: 1.22,
    archetype: 'melee_bleed_saw',
    vfxTagZh: '锯齿撕裂',
    vfxTagEn: 'Rending Rip',
    descriptionZh: '高频锯齿连段撕裂，对破防敌人额外造成 +35% 伤害',
    descriptionEn: 'Multi-hit rending saw strikes dealing +35% bonus damage to broken foes',
    accentHex: '#B5CF6A',
  },
  {
    id: 'knight_thunder_claymore',
    heroId: 'acorn_knight',
    nameZh: '雷霆圣树大剑',
    nameEn: 'Thunder Tree Claymore',
    rarity: 'epic',
    shopPrice: 65,
    textureKey: 'weapons/knight_thunder_claymore',
    iconPath: '/assets/weapons/knight_thunder_claymore.png',
    anchor: [0.18, 0.5],
    damageMult: 1.4,
    archetype: 'melee_chain_lightning',
    vfxTagZh: '连锁落雷',
    vfxTagEn: 'Chain Lightning',
    descriptionZh: '斩击命中后自动向附近 2–3 名敌人跳弹像素连锁闪电',
    descriptionEn: 'Slashes arc chain lightning across 2-3 nearby enemies on hit',
    accentHex: '#A9D8EC',
  },
  {
    id: 'knight_dawn_prismblade',
    heroId: 'acorn_knight',
    nameZh: '破晓星穹双光刃',
    nameEn: 'Dawn Prism Twinblade',
    rarity: 'epic',
    shopPrice: 75,
    textureKey: 'weapons/knight_dawn_prismblade',
    iconPath: '/assets/weapons/knight_dawn_prismblade.png',
    anchor: [0.22, 0.5],
    damageMult: 1.48,
    archetype: 'melee_cross_wave',
    vfxTagZh: '十字贯光',
    vfxTagEn: 'Cross Prism',
    descriptionZh: '挥出交叉 X 型双重贯屏光刃，穿透整条直线敌人',
    descriptionEn: 'Unleashes piercing X-shaped twin prism blades through entire enemy lines',
    accentHex: '#C9A2E0',
  },
  {
    id: 'knight_crimson_dragonblade',
    heroId: 'acorn_knight',
    nameZh: '绯红龙息圣剑',
    nameEn: 'Crimson Dragonblade',
    rarity: 'legendary',
    shopPrice: 110,
    textureKey: 'weapons/knight_crimson_dragonblade',
    iconPath: '/assets/weapons/knight_crimson_dragonblade.png',
    anchor: [0.18, 0.5],
    damageMult: 1.72,
    archetype: 'melee_dragon_wave',
    vfxTagZh: '三道龙息',
    vfxTagEn: 'Dragon Breath',
    descriptionZh: '暴击/长句挥出 3 道扇形绯红龙息剑波并引爆熔岩环',
    descriptionEn: 'Fires 3 fan-shaped crimson dragon breath waves with molten shockwaves',
    accentHex: '#FFD166',
  },

  // ===================== FIREFLY WEAVER (6) =====================
  {
    id: 'mage_firefly_lantern',
    heroId: 'firefly_weaver',
    nameZh: '萤火灯笼杖',
    nameEn: 'Firefly Lantern Staff',
    rarity: 'common',
    shopPrice: 0,
    textureKey: 'weapons/mage_firefly_lantern',
    iconPath: '/assets/weapons/mage_firefly_lantern.png',
    anchor: [0.22, 0.5],
    damageMult: 1.0,
    archetype: 'mage_homing_orb',
    vfxTagZh: '追踪星爆',
    vfxTagEn: 'Homing Starburst',
    descriptionZh: '曲线追踪暖黄萤火球，命中炸开十字星爆',
    descriptionEn: 'Curved homing firefly orbs detonating in warm pixel starbursts',
    accentHex: '#86AE4C',
  },
  {
    id: 'mage_frost_grimoire',
    heroId: 'firefly_weaver',
    nameZh: '霜晶秘典',
    nameEn: 'Frost Crystal Grimoire',
    rarity: 'rare',
    shopPrice: 35,
    textureKey: 'weapons/mage_frost_grimoire',
    iconPath: '/assets/weapons/mage_frost_grimoire.png',
    anchor: [0.3, 0.5],
    damageMult: 1.22,
    archetype: 'mage_frost_ring',
    vfxTagZh: '霜花缓速',
    vfxTagEn: 'Frost Nova',
    descriptionZh: '发射八角冰晶棱弹，命中炸开霜花环减速周围敌人 40%',
    descriptionEn: 'Fires frost prism bolts bursting into slowing cryo rings (-40% speed)',
    accentHex: '#A9D8EC',
  },
  {
    id: 'mage_storm_scepter',
    heroId: 'firefly_weaver',
    nameZh: '唤雷天穹杖',
    nameEn: 'Storm Sky Scepter',
    rarity: 'rare',
    shopPrice: 45,
    textureKey: 'weapons/mage_storm_scepter',
    iconPath: '/assets/weapons/mage_storm_scepter.png',
    anchor: [0.2, 0.5],
    damageMult: 1.28,
    archetype: 'mage_thunder_pillar',
    vfxTagZh: '瞬降天雷',
    vfxTagEn: 'Thunder Pillar',
    descriptionZh: '直接在目标头顶瞬降贯顶像素天雷柱并溅射电环',
    descriptionEn: 'Calls down instant overhead thunder pillars with shockwave splash',
    accentHex: '#93BCE6',
  },
  {
    id: 'mage_void_astrolabe',
    heroId: 'firefly_weaver',
    nameZh: '虚空星仪轮',
    nameEn: 'Void Astrolabe',
    rarity: 'epic',
    shopPrice: 70,
    textureKey: 'weapons/mage_void_astrolabe',
    iconPath: '/assets/weapons/mage_void_astrolabe.png',
    anchor: [0.35, 0.5],
    damageMult: 1.44,
    archetype: 'mage_void_helix',
    vfxTagZh: '双星电弧',
    vfxTagEn: 'Void Helix',
    descriptionZh: '发射螺旋双子星轨球，拉出紫金星能电弧切割沿途敌人',
    descriptionEn: 'Launches twin spiraling void orbs linked by slicing astral arcs',
    accentHex: '#C9A2E0',
  },
  {
    id: 'mage_aurora_prismstaff',
    heroId: 'firefly_weaver',
    nameZh: '极光折射权杖',
    nameEn: 'Aurora Prism Staff',
    rarity: 'epic',
    shopPrice: 80,
    textureKey: 'weapons/mage_aurora_prismstaff',
    iconPath: '/assets/weapons/mage_aurora_prismstaff.png',
    anchor: [0.18, 0.5],
    damageMult: 1.5,
    archetype: 'mage_prism_split',
    vfxTagZh: '三叉折射',
    vfxTagEn: 'Aurora Split',
    descriptionZh: '极光主光束命中首目标后三叉折射分裂打击周边 3 怪',
    descriptionEn: 'Aurora beam splits into 3 refracted prism rays on first impact',
    accentHex: '#9BE0D8',
  },
  {
    id: 'mage_genesis_codex',
    heroId: 'firefly_weaver',
    nameZh: '圣树创世圣典',
    nameEn: 'Genesis Tree Codex',
    rarity: 'legendary',
    shopPrice: 115,
    textureKey: 'weapons/mage_genesis_codex',
    iconPath: '/assets/weapons/mage_genesis_codex.png',
    anchor: [0.3, 0.5],
    damageMult: 1.75,
    archetype: 'mage_rune_meteor',
    vfxTagZh: '法阵星陨',
    vfxTagEn: 'Genesis Meteor',
    descriptionZh: '在怪群脚下展开金色言灵法阵，连续引爆 3 颗璀璨星陨',
    descriptionEn: 'Deploys a golden rune circle that detonates 3 consecutive starfalls',
    accentHex: '#FFD166',
  },

  // ===================== FEATHER RANGER (6) =====================
  {
    id: 'ranger_leaf_bow',
    heroId: 'feather_ranger',
    nameZh: '古木叶片长弓',
    nameEn: 'Ancient Leaf Longbow',
    rarity: 'common',
    shopPrice: 0,
    textureKey: 'weapons/ranger_leaf_bow',
    iconPath: '/assets/weapons/ranger_leaf_bow.png',
    anchor: [0.32, 0.5],
    damageMult: 1.0,
    archetype: 'ranger_pierce_arrow',
    vfxTagZh: '穿透羽箭',
    vfxTagEn: 'Piercing Feather',
    descriptionZh: '高速穿透翠绿羽箭，每 5 箭触发高伤金羽重箭',
    descriptionEn: 'High-speed piercing leaf arrows with 5-combo golden heavy arrow',
    accentHex: '#86AE4C',
  },
  {
    id: 'ranger_gale_crossbow',
    heroId: 'feather_ranger',
    nameZh: '疾风三连弩',
    nameEn: 'Gale Tri-Crossbow',
    rarity: 'rare',
    shopPrice: 35,
    textureKey: 'weapons/ranger_gale_crossbow',
    iconPath: '/assets/weapons/ranger_gale_crossbow.png',
    anchor: [0.24, 0.5],
    damageMult: 1.24,
    archetype: 'ranger_spread_bolt',
    vfxTagZh: '三连风弩',
    vfxTagEn: 'Triple Gale',
    descriptionZh: '每次射击并发 3 支扇形青白风刃短箭，压制力拉满',
    descriptionEn: 'Fires a 3-bolt fan volley of wind-blade bolts every shot',
    accentHex: '#9BE0D8',
  },
  {
    id: 'ranger_pinecone_cannon',
    heroId: 'feather_ranger',
    nameZh: '爆裂松果炮',
    nameEn: 'Blast Pinecone Cannon',
    rarity: 'rare',
    shopPrice: 45,
    textureKey: 'weapons/ranger_pinecone_cannon',
    iconPath: '/assets/weapons/ranger_pinecone_cannon.png',
    anchor: [0.24, 0.5],
    damageMult: 1.32,
    archetype: 'ranger_aoe_bomb',
    vfxTagZh: '爆裂范围',
    vfxTagEn: 'Blast AoE',
    descriptionZh: '发射燃烧重型松果弹，命中引爆 54px 半径火球大爆炸',
    descriptionEn: 'Launches burning pinecone shells exploding in a 54px fiery AoE',
    accentHex: '#F5A84A',
  },
  {
    id: 'ranger_rail_goldbow',
    heroId: 'feather_ranger',
    nameZh: '磁轨金羽狙击弓',
    nameEn: 'Goldfeather Railbow',
    rarity: 'epic',
    shopPrice: 70,
    textureKey: 'weapons/ranger_rail_goldbow',
    iconPath: '/assets/weapons/ranger_rail_goldbow.png',
    anchor: [0.3, 0.5],
    damageMult: 1.48,
    archetype: 'ranger_rail_beam',
    vfxTagZh: '贯屏金光',
    vfxTagEn: 'Rail Beam',
    descriptionZh: '轰出全屏瞬时穿透超能金光束，沿线炸开音爆光环',
    descriptionEn: 'Fires an instant full-screen piercing golden railgun beam',
    accentHex: '#FFD166',
  },
  {
    id: 'ranger_moon_boomerang',
    heroId: 'feather_ranger',
    nameZh: '幻影回旋月刃',
    nameEn: 'Phantom Moon Boomerang',
    rarity: 'epic',
    shopPrice: 75,
    textureKey: 'weapons/ranger_moon_boomerang',
    iconPath: '/assets/weapons/ranger_moon_boomerang.png',
    anchor: [0.35, 0.5],
    damageMult: 1.45,
    archetype: 'ranger_boomerang',
    vfxTagZh: '回旋二段',
    vfxTagEn: 'Moon Return',
    descriptionZh: '高速旋转双月光刃穿透去程后弧线飞回造成二次切割',
    descriptionEn: 'Spinning crescent blade pierces out and arcs back for double hits',
    accentHex: '#A9D8EC',
  },
  {
    id: 'ranger_skyfall_divinebow',
    heroId: 'feather_ranger',
    nameZh: '苍穹箭雨神弓',
    nameEn: 'Skyfall Divine Bow',
    rarity: 'legendary',
    shopPrice: 115,
    textureKey: 'weapons/ranger_skyfall_divinebow',
    iconPath: '/assets/weapons/ranger_skyfall_divinebow.png',
    anchor: [0.3, 0.5],
    damageMult: 1.75,
    archetype: 'ranger_arrow_rain',
    vfxTagZh: '苍穹箭雨',
    vfxTagEn: 'Skyfall Rain',
    descriptionZh: '主箭命中撕开金色光幕，降下 6 支倾泻光羽箭雨轰击全场',
    descriptionEn: 'Impacts tear open a golden sky rift raining 6 divine light arrows',
    accentHex: '#FFD166',
  },
] as const;

export const WEAPON_MAP: Readonly<Record<WeaponId, WeaponDef>> = WEAPON_DEFS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<WeaponId, WeaponDef>
);

export const STARTER_WEAPON_BY_HERO: Readonly<Record<HeroId, WeaponId>> = {
  acorn_knight: 'knight_acorn_blade',
  firefly_weaver: 'mage_firefly_lantern',
  feather_ranger: 'ranger_leaf_bow',
};

export function getStarterWeaponId(heroId: HeroId): WeaponId {
  return STARTER_WEAPON_BY_HERO[heroId];
}

export function getWeaponsForHero(heroId: HeroId): WeaponDef[] {
  return WEAPON_DEFS.filter((w) => w.heroId === heroId);
}

export function getWeaponDef(id: WeaponId): WeaponDef {
  return WEAPON_MAP[id];
}

export function getWeaponRefineDamageMult(refine: number): number {
  const safe = Math.max(0, Math.floor(refine));
  return 1 + safe * 0.18;
}
