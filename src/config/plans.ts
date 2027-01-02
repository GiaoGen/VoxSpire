import type { LocaleId } from '@/locales/types';

export type PlanTierId = 'guest' | 'free' | 'plus' | 'pro';
export type PaidPlanTierId = 'plus' | 'pro';
export type BillingInterval = 'monthly' | 'yearly';
export type VoicePassPackId = 'voice_pass_25' | 'voice_pass_60';

export interface TierQuotaSpec {
  dailyRuns: number;
  weeklyRuns: number;
  lifetimeRuns: number | null;
  maxSttSecondsPerRun: number;
  maxSttCallsPerRun: number;
  maxLlmCallsPerRun: number;
  historyLimit: number;
  priorityStt: boolean;
  coachingLevel: 'basic' | 'plus' | 'pro';
}

export interface SubscriptionPlanSpec {
  id: Exclude<PlanTierId, 'guest'>;
  nameEn: string;
  nameZh: string;
  taglineEn: string;
  taglineZh: string;
  monthlyUsd: number;
  yearlyUsd: number;
  yearlySavingsPct: number;
  popular?: boolean;
  quotas: TierQuotaSpec;
  featuresEn: readonly string[];
  featuresZh: readonly string[];
  paddleMonthlyEnvKey?: string;
  paddleYearlyEnvKey?: string;
}

export interface VoicePassPackSpec {
  id: VoicePassPackId;
  runs: number;
  priceUsd: number;
  nameEn: string;
  nameZh: string;
  checkoutDescEn: string;
  badgeEn?: string;
  badgeZh?: string;
  paddleEnvKey: string;
}

export const PLAN_QUOTAS: Record<PlanTierId, TierQuotaSpec> = {
  guest: {
    dailyRuns: 1,
    weeklyRuns: 1,
    lifetimeRuns: 1,
    maxSttSecondsPerRun: 600,
    maxSttCallsPerRun: 90,
    maxLlmCallsPerRun: 48,
    historyLimit: 10,
    priorityStt: false,
    coachingLevel: 'basic',
  },
  free: {
    dailyRuns: 3,
    weeklyRuns: 12,
    lifetimeRuns: null,
    maxSttSecondsPerRun: 600,
    maxSttCallsPerRun: 90,
    maxLlmCallsPerRun: 48,
    historyLimit: 20,
    priorityStt: false,
    coachingLevel: 'basic',
  },
  plus: {
    dailyRuns: 12,
    weeklyRuns: 50,
    lifetimeRuns: null,
    maxSttSecondsPerRun: 600,
    maxSttCallsPerRun: 90,
    maxLlmCallsPerRun: 48,
    historyLimit: 100,
    priorityStt: true,
    coachingLevel: 'plus',
  },
  pro: {
    dailyRuns: 25,
    weeklyRuns: 120,
    lifetimeRuns: null,
    maxSttSecondsPerRun: 900,
    maxSttCallsPerRun: 135,
    maxLlmCallsPerRun: 72,
    historyLimit: 500,
    priorityStt: true,
    coachingLevel: 'pro',
  },
};

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlanSpec[] = [
  {
    id: 'free',
    nameEn: 'Free',
    nameZh: '免费版',
    taglineEn: 'Start speaking, climb the global boards.',
    taglineZh: '登录即享每日云端语音对局与云存档。',
    monthlyUsd: 0,
    yearlyUsd: 0,
    yearlySavingsPct: 0,
    quotas: PLAN_QUOTAS.free,
    featuresEn: [
      '3 Cloud AI Voice runs / day (up to 12 / week)',
      'Cloud saves & verified Global Leaderboard',
      'Auto-claim your Guest Trial scores on sign-in',
      'Unlimited fallback with Free Browser Mic',
    ],
    featuresZh: [
      '每日 3 局云端 AI 语音（每周上限 12 局）',
      '云端成长存档 + 全球认证排行榜',
      '登录后自动认领游客历史成绩',
      '额度用完可切免费浏览器麦克风继续畅玩',
    ],
  },
  {
    id: 'plus',
    nameEn: 'VoxSpire Plus',
    nameZh: 'VoxSpire Plus',
    taglineEn: 'For daily debaters & flow-state regulars.',
    taglineZh: '为高频辩手与口语练兵玩家打造。',
    monthlyUsd: 10,
    yearlyUsd: 96,
    yearlySavingsPct: 20,
    popular: true,
    quotas: PLAN_QUOTAS.plus,
    paddleMonthlyEnvKey: 'PADDLE_PRICE_PLUS_MONTHLY',
    paddleYearlyEnvKey: 'PADDLE_PRICE_PLUS_YEARLY',
    featuresEn: [
      '12 Cloud AI Voice runs / day · 50 runs / week',
      'Priority low-latency Cloud STT (Safari & iOS seamless)',
      'AI Speech Breakdown (structure, vocabulary, persuasion)',
      '100-run cloud match history + Plus badge & 2 poster frames',
      '100% Fair Leaderboard — zero stat or score boosts',
    ],
    featuresZh: [
      '每日 12 局 · 每周 50 局高速云端 AI 语音',
      '优先低延迟云 STT 通道（Safari/iOS 无缝畅玩）',
      'AI 表达力深度复盘（结构/词汇/说服力拆解）',
      '100 局云端战绩回溯 + Plus 徽章与 2 款海报边框',
      '全服 100% 公平竞技 —— 绝无数值与分数加成',
    ],
  },
  {
    id: 'pro',
    nameEn: 'VoxSpire Pro',
    nameZh: 'VoxSpire Pro',
    taglineEn: 'Flagship voice accuracy & marathon capacity.',
    taglineZh: '旗舰语音精度、马拉松时长与口语教练复盘。',
    monthlyUsd: 20,
    yearlyUsd: 192,
    yearlySavingsPct: 20,
    quotas: PLAN_QUOTAS.pro,
    paddleMonthlyEnvKey: 'PADDLE_PRICE_PRO_MONTHLY',
    paddleYearlyEnvKey: 'PADDLE_PRICE_PRO_YEARLY',
    featuresEn: [
      '25 Cloud AI Voice runs / day · 120 runs / week',
      '15-min marathon Cloud Voice cap per run (vs 10-min)',
      'Flagship STT priority + Pro Coach report (quote rewrites & logic audit)',
      '500-run cloud history + watermark-free posters & Pro Crown',
      '100% Fair Leaderboard — zero stat or score boosts',
    ],
    featuresZh: [
      '每日 25 局 · 每周 120 局旗舰云端 AI 语音',
      '单局 15 分钟马拉松云语音上限（普通为 10 分钟）',
      '旗舰 STT 优先路由 + Pro 口语教练（金句改写/逻辑诊断）',
      '500 局云端战绩 + 无水印主题海报 & 全服榜 Pro 皇冠',
      '全服 100% 公平竞技 —— 绝无数值与分数加成',
    ],
  },
];

export const VOICE_PASS_PACKS: readonly VoicePassPackSpec[] = [
  {
    id: 'voice_pass_25',
    runs: 25,
    priceUsd: 5,
    nameEn: '25-Run AI Voice Pass',
    nameZh: '25 局 AI 语音加量包',
    checkoutDescEn:
      'One-time AI Cloud Voice compute pass (25 runs). Never expires. Consumed only after daily/weekly plan runs. Zero gameplay or stat advantage.',
    paddleEnvKey: 'PADDLE_PRICE_PASS_25',
  },
  {
    id: 'voice_pass_60',
    runs: 60,
    priceUsd: 10,
    nameEn: '60-Run AI Voice Pass',
    nameZh: '60 局 AI 语音加量包',
    checkoutDescEn:
      'One-time AI Cloud Voice compute pass (60 runs). Never expires. Consumed only after daily/weekly plan runs. Zero gameplay or stat advantage.',
    badgeEn: 'Best Value',
    badgeZh: '超值推荐',
    paddleEnvKey: 'PADDLE_PRICE_PASS_60',
  },
];

export function getQuotaSpecForTier(tier: PlanTierId): TierQuotaSpec {
  return PLAN_QUOTAS[tier] ?? PLAN_QUOTAS.free;
}

export function getPlanDisplayName(tier: PlanTierId, locale: LocaleId): string {
  if (tier === 'guest') return locale === 'zh-CN' ? '游客试玩' : 'Guest Trial';
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === tier);
  if (!plan) return 'Free';
  return locale === 'zh-CN' ? plan.nameZh : plan.nameEn;
}

export function getVoicePassById(id: string): VoicePassPackSpec | undefined {
  return VOICE_PASS_PACKS.find((p) => p.id === id);
}
