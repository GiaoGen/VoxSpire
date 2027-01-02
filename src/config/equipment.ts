import type {
  BiomeId,
  DifficultyId,
  GearAffix,
  GearItem,
  GearRarity,
  GearSlot,
  GearStats,
} from '@/game/core/types';
import type { LocaleId } from '@/locales/types';

export interface LocalizedGearAffix extends GearAffix {
  readonly labelEn: string;
}

export interface GearRarityMeta {
  readonly id: GearRarity;
  readonly rank: number;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly borderHex: string;
  readonly textHex: string;
  readonly bgHex: string;
  readonly glowHex: string;
  readonly statMult: number;
  readonly priceMult: number;
  readonly hasAffix: boolean;
}

export interface GearSlotMeta {
  readonly id: GearSlot;
  readonly emoji: string;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly roleZh: string;
  readonly roleEn: string;
  readonly iconPath: string;
}

export const GEAR_RARITY_ORDER: readonly GearRarity[] = [
  'common',
  'rare',
  'epic',
  'legendary',
  'mythic',
];

export const GEAR_RARITY_META: Readonly<Record<GearRarity, GearRarityMeta>> = {
  common: {
    id: 'common',
    rank: 0,
    nameZh: '普通',
    nameEn: 'Common',
    borderHex: '#94A3B8',
    textHex: '#E2E8F0',
    bgHex: '#1E293B',
    glowHex: '#94A3B8',
    statMult: 1.0,
    priceMult: 0.7,
    hasAffix: false,
  },
  rare: {
    id: 'rare',
    rank: 1,
    nameZh: '稀有',
    nameEn: 'Rare',
    borderHex: '#38BDF8',
    textHex: '#7DD3FC',
    bgHex: '#0F2942',
    glowHex: '#38BDF8',
    statMult: 1.35,
    priceMult: 1.0,
    hasAffix: true,
  },
  epic: {
    id: 'epic',
    rank: 2,
    nameZh: '史诗',
    nameEn: 'Epic',
    borderHex: '#C084FC',
    textHex: '#E9D5FF',
    bgHex: '#2B1442',
    glowHex: '#A855F7',
    statMult: 1.75,
    priceMult: 1.35,
    hasAffix: true,
  },
  legendary: {
    id: 'legendary',
    rank: 3,
    nameZh: '传说',
    nameEn: 'Legendary',
    borderHex: '#FBBF24',
    textHex: '#FDE68A',
    bgHex: '#3B230A',
    glowHex: '#F59E0B',
    statMult: 2.25,
    priceMult: 1.8,
    hasAffix: true,
  },
  mythic: {
    id: 'mythic',
    rank: 4,
    nameZh: '神话',
    nameEn: 'Mythic',
    borderHex: '#FB7185',
    textHex: '#FECDD3',
    bgHex: '#431020',
    glowHex: '#F43F5E',
    statMult: 2.85,
    priceMult: 2.35,
    hasAffix: true,
  },
};

export const GEAR_SLOT_LIST: readonly GearSlot[] = [
  'armor',
  'boots',
  'ring',
  'amulet',
];

export const GEAR_SLOT_META: Readonly<Record<GearSlot, GearSlotMeta>> = {
  armor: {
    id: 'armor',
    emoji: '🛡️',
    nameZh: '护甲',
    nameEn: 'Armor',
    roleZh: '生存 · 护甲与生命',
    roleEn: 'Defense · Armor & Max HP',
    iconPath: '/assets/ui/gear_armor.png',
  },
  boots: {
    id: 'boots',
    emoji: '👢',
    nameZh: '战靴',
    nameEn: 'Boots',
    roleZh: '机动 · 移速与闪避',
    roleEn: 'Mobility · Move Speed & Agility',
    iconPath: '/assets/ui/gear_boots.png',
  },
  ring: {
    id: 'ring',
    emoji: '💍',
    nameZh: '徽戒',
    nameEn: 'Ring',
    roleZh: '输出 · 攻击与暴击',
    roleEn: 'Offense · ATK, Fire Rate & Crit',
    iconPath: '/assets/ui/gear_ring.png',
  },
  amulet: {
    id: 'amulet',
    emoji: '🧿',
    nameZh: '护符',
    nameEn: 'Amulet',
    roleZh: '续航 · 击杀回血与暴伤',
    roleEn: 'Sustain · Kill Heal, Crit DMG & Gold',
    iconPath: '/assets/ui/gear_amulet.png',
  },
};

export function getRarityRank(rarity: GearRarity): number {
  return GEAR_RARITY_META[rarity].rank;
}

export function getNextRarity(rarity: GearRarity): GearRarity {
  const idx = GEAR_RARITY_ORDER.indexOf(rarity);
  if (idx < 0 || idx >= GEAR_RARITY_ORDER.length - 1) return 'mythic';
  return GEAR_RARITY_ORDER[idx + 1];
}

export function maxRarity(a: GearRarity, b: GearRarity): GearRarity {
  return getRarityRank(a) >= getRarityRank(b) ? a : b;
}

export type RarityWeightTuple = readonly [number, number, number, number, number];

const HYPER_WEIGHT_TILT: readonly [number, number, number, number, number] = [
  0.55, 0.72, 1.0, 1.45, 1.85,
];

/**
 * Dynamic rarity weights [common, rare, epic, legendary, mythic] by completed wave:
 * - W3 (<=3):   25 / 55 / 18 / 2 / 0  (shop guarantees >= 1 rare)
 * - W6 (4..6):   0 / 35 / 45 / 18 / 2 (common 0%, shop guarantees >= 1 epic)
 * - W8/W9 (7..11): 0 / 10 / 45 / 35 / 10 (shop guarantees >= 1 legendary)
 * - W12+ (>=12): 0 /  0 / 25 / 50 / 25 (common & rare extinct)
 * Hyper difficulty shifts nonzero weight upward toward higher rarities without reviving eliminated tiers.
 */
export function getGearRarityWeights(
  completedWave: number,
  difficulty: DifficultyId
): RarityWeightTuple {
  const w = Math.max(1, Math.floor(completedWave));
  let base: RarityWeightTuple;
  if (w <= 3) {
    base = [25, 55, 18, 2, 0];
  } else if (w <= 6) {
    base = [0, 35, 45, 18, 2];
  } else if (w <= 11) {
    base = [0, 10, 45, 35, 10];
  } else {
    base = [0, 0, 25, 50, 25];
  }

  if (difficulty !== 'hyper') {
    return base;
  }

  return [
    Number((base[0] * HYPER_WEIGHT_TILT[0]).toFixed(2)),
    Number((base[1] * HYPER_WEIGHT_TILT[1]).toFixed(2)),
    Number((base[2] * HYPER_WEIGHT_TILT[2]).toFixed(2)),
    Number((base[3] * HYPER_WEIGHT_TILT[3]).toFixed(2)),
    Number((base[4] * HYPER_WEIGHT_TILT[4]).toFixed(2)),
  ];
}

/**
 * Guaranteed minimum rarity for at least 1 slot in the blacksmith shop at this wave.
 */
export function getGuaranteedShopRarity(completedWave: number): GearRarity {
  const w = Math.max(1, Math.floor(completedWave));
  if (w <= 3) return 'rare';
  if (w <= 6) return 'epic';
  return 'legendary';
}

const DIFFICULTY_ILV_OFFSET: Readonly<Record<DifficultyId, number>> = {
  chill: 0,
  standard: 0,
  hyper: 1,
};

export function computeGearItemLevel(
  completedWave: number,
  difficulty: DifficultyId,
  forceBonusLevel = 0
): number {
  const diffOffset = DIFFICULTY_ILV_OFFSET[difficulty] ?? 0;
  const baseLv = Math.max(1, Math.round(completedWave + diffOffset));
  return Math.max(1, baseLv + Math.max(0, Math.floor(forceBonusLevel)));
}

export function rollGearRarity(
  completedWave: number,
  difficulty: DifficultyId,
  rng: () => number = Math.random,
  minRarity?: GearRarity
): GearRarity {
  const weights = getGearRarityWeights(completedWave, difficulty);
  const minRank = minRarity ? getRarityRank(minRarity) : 0;

  let total = 0;
  const filtered: number[] = [];
  for (let i = 0; i < GEAR_RARITY_ORDER.length; i++) {
    const w = i >= minRank ? weights[i] : 0;
    filtered.push(w);
    total += w;
  }

  if (total <= 0) {
    return minRarity ?? 'rare';
  }

  let roll = rng() * total;
  for (let i = 0; i < GEAR_RARITY_ORDER.length; i++) {
    roll -= filtered[i];
    if (roll <= 0 && filtered[i] > 0) {
      return GEAR_RARITY_ORDER[i];
    }
  }

  for (let i = GEAR_RARITY_ORDER.length - 1; i >= 0; i--) {
    if (filtered[i] > 0) return GEAR_RARITY_ORDER[i];
  }
  return minRarity ?? 'rare';
}

interface BiomeGearFlavor {
  readonly id: BiomeId;
  readonly statTiltKeys: readonly (keyof GearStats)[];
  readonly preferredAffixes: readonly GearAffix['id'][];
  readonly namesZh: Readonly<Record<GearSlot, readonly string[]>>;
  readonly namesEn: Readonly<Record<GearSlot, readonly string[]>>;
}

const BIOME_FLAVORS: Readonly<Record<BiomeId, BiomeGearFlavor>> = {
  thorn_hive: {
    id: 'thorn_hive',
    statTiltKeys: ['armor', 'atkPct', 'critChance'],
    preferredAffixes: ['thorns_wave', 'break_dmg_bonus', 'crit_chain'],
    namesZh: {
      armor: ['琥珀甲壳铠', '荆棘重壳甲'],
      boots: ['荆刺踏风靴', '琥珀铁棘靴'],
      ring: ['蜂刺琥珀戒', '荆王尖刺戒'],
      amulet: ['蜂巢蜜珀符', '棘刺徽章符'],
    },
    namesEn: {
      armor: ['Amber Carapace Plate', 'Thornhive Shellmail'],
      boots: ['Thornstride Boots', 'Amber Spur Greaves'],
      ring: ['Stinger Amber Ring', 'Briarfang Signet'],
      amulet: ['Hive Amber Amulet', 'Thorncrest Charm'],
    },
  },
  spore_cavern: {
    id: 'spore_cavern',
    statTiltKeys: ['maxHpBonus', 'killHealAmount', 'coinBonusPct'],
    preferredAffixes: [
      'graze_heal',
      'wave_shield',
      'speech_shield_bonus',
      'magnet_boost',
    ],
    namesZh: {
      armor: ['荧光菌丝铠', '幽苔孢壁甲'],
      boots: ['幽苔轻步靴', '菌光涉影靴'],
      ring: ['秘菌灵纹戒', '幽孢聚光戒'],
      amulet: ['荧光菌纹护符', '孢灵甘露符'],
    },
    namesEn: {
      armor: ['Glow-Mycelium Mail', 'Sporeweave Hauberk'],
      boots: ['Sporestep Boots', 'Mossglow Treads'],
      ring: ['Mycelium Glyph Ring', 'Cavern Lumina Band'],
      amulet: ['Bioluminescent Amulet', 'Sporedew Talisman'],
    },
  },
  cloudtop_aerie: {
    id: 'cloudtop_aerie',
    statTiltKeys: ['moveSpeedPct', 'dodgeAgilityPct', 'fireRatePct', 'critDmg'],
    preferredAffixes: [
      'graze_counter',
      'fever_extend',
      'invuln_extend',
      'crit_chain',
    ],
    namesZh: {
      armor: ['风暴羽鳞铠', '云霄御风甲'],
      boots: ['云羽疾风靴', '苍穹凌空靴'],
      ring: ['雷鹰疾鸣戒', '晴岚裂风戒'],
      amulet: ['苍穹风铃护符', '云翼秘风符'],
    },
    namesEn: {
      armor: ['Stormplume Brigandine', 'Skycrest Wingmail'],
      boots: ['Cloudfeather Galeboots', 'Aerie Skyrunner Boots'],
      ring: ['Galehawk Signet', 'Thunderwing Ring'],
      amulet: ['Skywind Chime Amulet', 'Cloudwing Talisman'],
    },
  },
};

const DEFAULT_NAMES_ZH: Readonly<Record<GearSlot, readonly string[]>> = {
  armor: ['世界树铁壁铠', '古木守望甲'],
  boots: ['翠风巡林靴', '轻枝疾行靴'],
  ring: ['言灵共鸣戒', '枝纹战意戒'],
  amulet: ['树灵守护护符', '晨露祈愿符'],
};

const DEFAULT_NAMES_EN: Readonly<Record<GearSlot, readonly string[]>> = {
  armor: ['Worldtree Bastion Plate', 'Heartwood Guardmail'],
  boots: ['Verdant Strider Boots', 'Breezebranch Greaves'],
  ring: ['Vox Resonance Ring', 'Runewood Signet'],
  amulet: ['Treeling Ward Amulet', 'Morningdew Talisman'],
};

const SLOT_AFFIX_POOLS: Readonly<Record<GearSlot, readonly GearAffix['id'][]>> = {
  armor: ['thorns_wave', 'wave_shield', 'speech_shield_bonus', 'invuln_extend'],
  boots: ['graze_counter', 'graze_heal', 'invuln_extend', 'magnet_boost'],
  ring: ['crit_chain', 'break_dmg_bonus', 'fever_extend', 'graze_counter'],
  amulet: [
    'wave_shield',
    'speech_shield_bonus',
    'fever_extend',
    'magnet_boost',
    'graze_heal',
  ],
};

function formatGearAffixEn(id: GearAffix['id'], value: number): string {
  switch (id) {
    case 'graze_counter':
      return `Graze Counter: Fires a ${value}-DMG homing bolt on Graze`;
    case 'graze_heal':
      return `Graze Mend: Restores ${value} HP on every Graze`;
    case 'crit_chain':
      return `Crit Lightning: ${Math.round(value * 100)}% chance to arc chain lightning on Crit`;
    case 'thorns_wave':
      return `Thorn Shockwave: Releases a ${value}-DMG knockback pulse when hit`;
    case 'speech_shield_bonus':
      return `Mic Bastion: +${Math.round(value * 100)}% extra Mic Shield DR while speaking`;
    case 'fever_extend':
      return `Fever Burn: Flow Fever duration +${value}s`;
    case 'wave_shield':
      return `Wave Barrier: Gain ${value} temp shield at wave start`;
    case 'magnet_boost':
      return `Magnet Vortex: Coin & dew pickup radius +${Math.round(value * 100)}%`;
    case 'break_dmg_bonus':
      return `Guard Shatter: +${Math.round(value * 100)}% bonus Guard Break damage`;
    case 'invuln_extend':
      return `Shadow Ward: Post-hit invulnerability +${value}s`;
  }
}

/**
 * Returns the localized label for any GearAffix (supports both LocalizedGearAffix and legacy GearAffix).
 */
export function getGearAffixLabel(
  affix: GearAffix | LocalizedGearAffix,
  locale: LocaleId
): string {
  if (locale === 'zh-CN') return affix.labelZh;
  if ('labelEn' in affix && typeof affix.labelEn === 'string' && affix.labelEn) {
    return affix.labelEn;
  }
  return formatGearAffixEn(affix.id, affix.value);
}

function buildAffix(
  id: GearAffix['id'],
  rarityMult: number,
  itemLevel: number
): LocalizedGearAffix {
  const lvScale = 1 + (itemLevel - 1) * 0.08;
  switch (id) {
    case 'graze_counter': {
      const value = Math.max(10, Math.round(14 * rarityMult * lvScale));
      return {
        id,
        value,
        labelZh: `擦弹反击：擦弹自动发射 ${value} 伤害追踪箭`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'graze_heal': {
      const value = Math.max(2, Math.round(2.4 * rarityMult));
      return {
        id,
        value,
        labelZh: `擦弹回春：每次擦弹回复 ${value} 点生命`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'crit_chain': {
      const value = Math.min(0.65, Number((0.14 * rarityMult).toFixed(2)));
      return {
        id,
        value,
        labelZh: `暴击连雷：暴击时 ${Math.round(value * 100)}% 触发连锁雷击`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'thorns_wave': {
      const value = Math.max(14, Math.round(18 * rarityMult * lvScale));
      return {
        id,
        value,
        labelZh: `荆棘震波：受击释放 ${value} 伤害击退波`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'speech_shield_bonus': {
      const value = Math.min(0.25, Number((0.05 * rarityMult).toFixed(2)));
      return {
        id,
        value,
        labelZh: `言灵壁垒：说话期间减伤额外 +${Math.round(value * 100)}%`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'fever_extend': {
      const value = Number((1.2 * rarityMult).toFixed(1));
      return {
        id,
        value,
        labelZh: `沸腾延烧：语流沸腾持续时间 +${value}秒`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'wave_shield': {
      const value = Math.max(10, Math.round(12 * rarityMult * lvScale));
      return {
        id,
        value,
        labelZh: `开波护盾：每波开始获得 ${value} 点临时护盾`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'magnet_boost': {
      const value = Number((0.24 * rarityMult).toFixed(2));
      return {
        id,
        value,
        labelZh: `磁力漩涡：金币与露珠吸附范围 +${Math.round(value * 100)}%`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'break_dmg_bonus': {
      const value = Number((0.16 * rarityMult).toFixed(2));
      return {
        id,
        value,
        labelZh: `破防重创：反驳破防伤害额外 +${Math.round(value * 100)}%`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
    case 'invuln_extend': {
      const value = Number(Math.min(0.45, 0.1 * rarityMult).toFixed(2));
      return {
        id,
        value,
        labelZh: `残影庇护：受击无敌时间 +${value}秒`,
        labelEn: formatGearAffixEn(id, value),
      };
    }
  }
}

function pickAffixId(
  slot: GearSlot,
  biomeId: BiomeId | undefined,
  rng: () => number
): GearAffix['id'] {
  const pool = SLOT_AFFIX_POOLS[slot];
  const preferred = biomeId ? BIOME_FLAVORS[biomeId].preferredAffixes : [];
  const weights = pool.map((id) => (preferred.includes(id) ? 2.2 : 1.0));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

function roundPct(val: number, cap: number): number {
  return Math.min(cap, Number(val.toFixed(3)));
}

/**
 * Computes a normalized power score for gear comparison across the same or different slots.
 */
export function computeGearPower(
  stats: GearStats,
  rarity: GearRarity,
  itemLevel: number,
  affix?: GearAffix
): number {
  const statScore =
    (stats.armor ?? 0) * 4.5 +
    (stats.maxHpBonus ?? 0) * 1.4 +
    (stats.moveSpeedPct ?? 0) * 320 +
    (stats.dodgeAgilityPct ?? 0) * 220 +
    (stats.atkPct ?? 0) * 260 +
    (stats.fireRatePct ?? 0) * 210 +
    (stats.critChance ?? 0) * 280 +
    (stats.critDmg ?? 0) * 170 +
    (stats.killHealAmount ?? 0) * 6.5 +
    (stats.coinBonusPct ?? 0) * 120;

  const affixScore = affix ? 18 * GEAR_RARITY_META[rarity].statMult : 0;
  const lvScore = itemLevel * 2;
  return Math.max(1, Math.round(statScore + affixScore + lvScore));
}

export function computeGearPrice(
  completedWave: number,
  rarity: GearRarity
): number {
  const w = Math.max(0, Math.floor(completedWave));
  return Math.round((48 + w * 18) * GEAR_RARITY_META[rarity].priceMult);
}

export interface GenerateGearItemOptions {
  slot: GearSlot;
  completedWave: number;
  difficulty: DifficultyId;
  biomeId?: BiomeId;
  minRarity?: GearRarity;
  forceBonusLevel?: number;
  rng?: () => number;
  idPrefix?: string;
}

let gearUidSeq = 1;

export function generateGearItem(opts: GenerateGearItemOptions): GearItem {
  const rng = opts.rng ?? Math.random;
  const bonusLv = Math.max(0, Math.floor(opts.forceBonusLevel ?? 0));
  const rarity = rollGearRarity(
    opts.completedWave,
    opts.difficulty,
    rng,
    opts.minRarity
  );
  const rarityMeta = GEAR_RARITY_META[rarity];
  const slotMeta = GEAR_SLOT_META[opts.slot];
  const itemLevel = computeGearItemLevel(
    opts.completedWave,
    opts.difficulty,
    bonusLv
  );

  // Formula: baseStat * rarityMult * (1 + (iLv - 1) * 0.12)
  const scale = rarityMeta.statMult * (1 + (itemLevel - 1) * 0.12);
  const variance = () => 0.96 + rng() * 0.08; // +/-4% crisp roll variance

  const biomeFlavor = opts.biomeId ? BIOME_FLAVORS[opts.biomeId] : undefined;
  const tilt = (key: keyof GearStats): number =>
    biomeFlavor && biomeFlavor.statTiltKeys.includes(key) ? 1.15 : 1.0;

  const stats: GearStats = {};
  switch (opts.slot) {
    case 'armor':
      stats.armor = Math.max(
        3,
        Math.round(6 * scale * tilt('armor') * variance())
      );
      stats.maxHpBonus = Math.max(
        6,
        Math.round(10 * scale * tilt('maxHpBonus') * variance())
      );
      break;
    case 'boots':
      stats.moveSpeedPct = roundPct(
        0.06 * scale * tilt('moveSpeedPct') * variance(),
        0.48
      );
      stats.dodgeAgilityPct = roundPct(
        0.07 * scale * tilt('dodgeAgilityPct') * variance(),
        0.55
      );
      break;
    case 'ring':
      stats.atkPct = roundPct(
        0.07 * scale * tilt('atkPct') * variance(),
        0.75
      );
      stats.critChance = roundPct(
        0.04 * scale * tilt('critChance') * variance(),
        0.35
      );
      stats.fireRatePct = roundPct(
        0.045 * scale * tilt('fireRatePct') * variance(),
        0.45
      );
      break;
    case 'amulet':
      stats.killHealAmount = Math.max(
        2,
        Math.round(2.5 * scale * tilt('killHealAmount') * variance())
      );
      stats.critDmg = roundPct(
        0.09 * scale * tilt('critDmg') * variance(),
        0.55
      );
      stats.coinBonusPct = roundPct(
        0.06 * scale * tilt('coinBonusPct') * variance(),
        0.55
      );
      break;
  }

  const affix = rarityMeta.hasAffix
    ? buildAffix(pickAffixId(opts.slot, opts.biomeId, rng), rarityMeta.statMult, itemLevel)
    : undefined;

  const namesZh = biomeFlavor
    ? biomeFlavor.namesZh[opts.slot]
    : DEFAULT_NAMES_ZH[opts.slot];
  const namesEn = biomeFlavor
    ? biomeFlavor.namesEn[opts.slot]
    : DEFAULT_NAMES_EN[opts.slot];
  const nameIdx = Math.min(
    namesZh.length - 1,
    Math.floor(rng() * namesZh.length)
  );
  const forgeTag = bonusLv > 0 ? ` +${bonusLv}` : '';

  const gearPower = computeGearPower(stats, rarity, itemLevel, affix);
  const price = computeGearPrice(opts.completedWave, rarity);

  return {
    id: `${opts.idPrefix ?? 'gear'}_${gearUidSeq++}_${opts.slot}_${rarity}_lv${itemLevel}`,
    slot: opts.slot,
    rarity,
    itemLevel,
    nameZh: `${namesZh[nameIdx]}${forgeTag}`,
    nameEn: `${namesEn[nameIdx]}${forgeTag}`,
    iconPath: slotMeta.iconPath,
    stats,
    affix,
    gearPower,
    price,
    biomeFlavor: opts.biomeId,
  };
}
