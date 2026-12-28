import type { UpgradeDef, UpgradeId } from '@/game/core/types';

export const UPGRADE_DEFS: readonly UpgradeDef[] = [
  {
    id: 'breathless_chant',
    nameZh: '屏息咏唱',
    nameEn: 'Breathless Chant',
    descZh: '按住 Space 持续蓄力收音（最长 12s），松开倾泻高倍率字弹弹幕',
    descEn:
      'Hold Space to charge speech up to 12s, unleashing a high-damage word barrage',
    maxStacks: 1,
    accentHex: '#FFD166',
    iconPath: '/assets/ui/card_charge.png',
    voiceAliasesZh: ['屏息咏唱', '屏息', '咏唱', '蓄力'],
    voiceAliasesEn: ['breathless chant', 'breathless', 'chant', 'charge'],
  },
  {
    id: 'echo_ricochet',
    nameZh: '回音',
    nameEn: 'Echo Ricochet',
    descZh: '字弹命中后有 30% / 55% / 80% 概率弹射至附近另一名敌人',
    descEn:
      'Word bullets gain 30% / 55% / 80% chance to ricochet to another nearby enemy',
    maxStacks: 3,
    accentHex: '#9BE0D8',
    iconPath: '/assets/ui/card_storm.png',
    voiceAliasesZh: ['回音', '回声', '弹射', '反弹'],
    voiceAliasesEn: ['echo ricochet', 'echo', 'ricochet', 'bounce'],
  },
  {
    id: 'long_winded',
    nameZh: '长篇大论',
    nameEn: 'Long-Winded',
    descZh: '蓄力收音上限 +4s，蓄力伤害倍率额外 +0.5',
    descEn:
      '+4s max charge duration and +0.5 bonus charge damage multiplier per stack',
    maxStacks: 3,
    accentHex: '#F5A84A',
    iconPath: '/assets/ui/card_charge.png',
    voiceAliasesZh: ['长篇大论', '长篇', '大论', '长话'],
    voiceAliasesEn: ['long-winded', 'long winded', 'long', 'winded'],
  },
  {
    id: 'quote_collector',
    nameZh: '金句收藏家',
    nameEn: 'Quote Collector',
    descZh: 'Wow 妙语冷却缩短：20s → 14s → 10s → 8s',
    descEn: 'Reduces Wow trigger cooldown: 20s -> 14s -> 10s -> 8s',
    maxStacks: 3,
    accentHex: '#FFD166',
    iconPath: '/assets/ui/card_meteor.png',
    voiceAliasesZh: ['金句收藏家', '金句', '收藏家', '妙语'],
    voiceAliasesEn: ['quote collector', 'quote', 'collector', 'wow'],
  },
  {
    id: 'booming_voice',
    nameZh: '声如洪钟',
    nameEn: 'Booming Voice',
    descZh: '声波弹伤害 +40% / +80% / +120%',
    descEn: 'Voice Bolt damage +40% per stack',
    maxStacks: 3,
    accentHex: '#A9D8EC',
    iconPath: '/assets/ui/card_speechless.png',
    voiceAliasesZh: ['声如洪钟', '洪钟', '大声', '声波'],
    voiceAliasesEn: ['booming voice', 'booming', 'voice', 'loud'],
  },
  {
    id: 'pearls_of_wisdom',
    nameZh: '字字珠玑',
    nameEn: 'Pearls of Wisdom',
    descZh: '单句字弹上限 +4，单颗字弹伤害 +10%',
    descEn: '+4 word bullet cap and +10% word bullet damage per stack',
    maxStacks: 3,
    accentHex: '#FFF1B8',
    iconPath: '/assets/ui/card_meteor.png',
    voiceAliasesZh: ['字字珠玑', '珠玑', '字弹'],
    voiceAliasesEn: ['pearls of wisdom', 'pearls', 'wisdom', 'pearl'],
  },
  {
    id: 'speech_shield_plus',
    nameZh: '言灵护体+',
    nameEn: 'Speech Shield+',
    descZh: '说话时减伤提升：30% → 40% → 50% → 60%',
    descEn:
      'Increases damage reduction while speaking: 30% -> 40% -> 50% -> 60%',
    maxStacks: 3,
    accentHex: '#93BCE6',
    iconPath: '/assets/ui/card_frost.png',
    voiceAliasesZh: ['言灵护体+', '言灵护体', '护体', '护盾', '减伤'],
    voiceAliasesEn: ['speech shield+', 'speech shield', 'shield', 'armor'],
  },
  {
    id: 'inspiration_spring',
    nameZh: '灵感泉涌',
    nameEn: 'Inspiration Spring',
    descZh: '灵感槽上限 +2s，有效发言回充速度 +40%',
    descEn: '+2s max Inspiration gauge and +40% recharge rate per stack',
    maxStacks: 3,
    accentHex: '#C9A2E0',
    iconPath: '/assets/ui/card_frost.png',
    voiceAliasesZh: ['灵感泉涌', '灵感', '泉涌', '时缓'],
    voiceAliasesEn: ['inspiration spring', 'inspiration', 'spring', 'focus'],
  },
  {
    id: 'break_master',
    nameZh: '破防专家',
    nameEn: 'Break Master',
    descZh: '破防易伤提升至 ×3 / ×3.5 / ×4，每次破防回复 5 / 10 / 15 HP',
    descEn:
      'Defense Break vulnerability x3 / x3.5 / x4 and heals 5 / 10 / 15 HP on break',
    maxStacks: 3,
    accentHex: '#F08A6E',
    iconPath: '/assets/ui/card_speechless.png',
    voiceAliasesZh: ['破防专家', '破防', '专家', '反驳'],
    voiceAliasesEn: ['break master', 'break', 'master', 'counter'],
  },
] as const;

export const UPGRADE_MAP: Record<UpgradeId, UpgradeDef> = UPGRADE_DEFS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<UpgradeId, UpgradeDef>
);
