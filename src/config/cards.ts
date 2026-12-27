import type { UltimateCardKind, WowType } from '@/game/core/types';

export interface WowRewardSpec {
  wowType: WowType;
  rewardKind: 'card' | 'buff' | 'debuff';
  cardKind?: UltimateCardKind;
  name: string;
  nameEn: string;
  badge: string;
  badgeEn: string;
  iconPath: string;
  description: string;
}

export const WOW_REWARD_MAP: Record<WowType, WowRewardSpec> = {
  ANALOGY: {
    wowType: 'ANALOGY',
    rewardKind: 'card',
    cardKind: 'meteor',
    name: '逻辑陨石',
    nameEn: 'Logic Meteor',
    badge: '✨ 神类比！',
    badgeEn: '✨ Brilliant Analogy!',
    iconPath: '/assets/ui/card_meteor.png',
    description: '召唤刻着原话的巨型橡果，全屏巨额伤害清空普通杂兵',
  },
  HUMOR: {
    wowType: 'HUMOR',
    rewardKind: 'card',
    cardKind: 'storm',
    name: '言灵风暴',
    nameEn: 'Word Storm',
    badge: '✨ 幽默暴击！',
    badgeEn: '✨ Humor Crit!',
    iconPath: '/assets/ui/card_storm.png',
    description: '3道落叶旋风绕身6秒，绞杀近身怪并吸取金币',
  },
  STORY: {
    wowType: 'STORY',
    rewardKind: 'card',
    cardKind: 'frost',
    name: '降维打击',
    nameEn: 'Frost Dew',
    badge: '✨ 绝妙细节！',
    badgeEn: '✨ Vivid Detail!',
    iconPath: '/assets/ui/card_frost.png',
    description: '霜露冻结全场4秒，并立刻回满灵感槽',
  },
  INSIGHT: {
    wowType: 'INSIGHT',
    rewardKind: 'buff',
    name: '灵感过载',
    nameEn: 'Inspiration Overload',
    badge: '✨ 深度洞见！',
    badgeEn: '✨ Deep Insight!',
    iconPath: '/assets/ui/card_charge.png',
    description: '8秒内伤害×1.5、字弹数量×2',
  },
  REBUTTAL: {
    wowType: 'REBUTTAL',
    rewardKind: 'debuff',
    name: '哑口无言',
    nameEn: 'Speechless',
    badge: '✨ 犀利反驳！',
    badgeEn: '✨ Sharp Rebuttal!',
    iconPath: '/assets/ui/card_speechless.png',
    description: '8秒全场减速50%且易伤25%，论战中直接震碎枭王护盾',
  },
};
