import type { LocaleId } from '@/locales/types';

export type TopicLocaleScope = 'all' | 'en' | 'zh';

export interface TopicDef {
  readonly id: string;
  readonly emoji: string;
  readonly localeScope: TopicLocaleScope;
  readonly categoryZh: string;
  readonly categoryEn: string;
  readonly titleZh: string;
  readonly titleEn: string;
  readonly tagsZh: readonly string[];
  readonly tagsEn: readonly string[];
  readonly promptHintZh: string;
  readonly promptHintEn: string;
  readonly prepVariants?: {
    readonly en?: readonly string[];
    readonly zh?: readonly string[];
  };
}

/**
 * Curated official debate topics (V1.4 + V2.0 bilingual Western & global bank).
 * Deliberately neutral with zero pre-assigned stance so players can argue
 * whichever angle sparks their voice. Existing 12 IDs are preserved for
 * backward compatibility with historical leaderboards & fallback prep banks.
 */
export const DEBATE_TOPICS: readonly TopicDef[] = [
  {
    id: 'sweet_vs_salty_tofu',
    emoji: '🍮',
    localeScope: 'zh',
    categoryZh: '饮食',
    categoryEn: 'Food',
    titleZh: '甜豆花还是咸豆花？',
    titleEn: 'Sweet vs. Salty Tofu Pudding',
    tagsZh: ['口味习惯', '地域文化', '早餐仪式感'],
    tagsEn: ['Taste habits', 'Regional culture', 'Breakfast ritual'],
    promptHintZh: '口味习惯 · 地域文化 · 早餐仪式感',
    promptHintEn: 'Taste habits · Regional culture · Breakfast ritual',
  },
  {
    id: 'pineapple_on_pizza',
    emoji: '🍕',
    localeScope: 'all',
    categoryZh: '饮食',
    categoryEn: 'Food',
    titleZh: '披萨上该不该放菠萝？',
    titleEn: 'Does Pineapple Belong on Pizza?',
    tagsZh: ['酸甜平衡', '饮食传统', '创意融合'],
    tagsEn: ['Sweet-savory balance', 'Tradition', 'Culinary creativity'],
    promptHintZh: '酸甜平衡 · 饮食传统 · 创意融合',
    promptHintEn: 'Sweet-savory balance · Tradition · Culinary creativity',
  },
  {
    id: 'ai_replaces_creativity',
    emoji: '🤖',
    localeScope: 'all',
    categoryZh: '科技',
    categoryEn: 'Tech',
    titleZh: 'AI 会取代人类创造力吗？',
    titleEn: 'Will AI Ever Replace Human Creativity?',
    tagsZh: ['工具赋能', '原创定义', '审美与共情'],
    tagsEn: ['Tool augmentation', 'Originality', 'Taste & empathy'],
    promptHintZh: '工具赋能 · 原创定义 · 审美与共情',
    promptHintEn: 'Tool augmentation · Originality · Taste & empathy',
  },
  {
    id: 'work_from_home',
    emoji: '💻',
    localeScope: 'all',
    categoryZh: '职场',
    categoryEn: 'Work',
    titleZh: '居家办公比坐班更好吗？',
    titleEn: 'Remote Work vs. Office: Which Really Wins?',
    tagsZh: ['通勤成本', '协作摩擦', '工作生活边界'],
    tagsEn: ['Commute cost', 'Collaboration', 'Work-life boundaries'],
    promptHintZh: '通勤成本 · 协作摩擦 · 工作生活边界',
    promptHintEn: 'Commute cost · Collaboration · Work-life boundaries',
  },
  {
    id: 'early_bird_vs_night_owl',
    emoji: '🌙',
    localeScope: 'all',
    categoryZh: '效率',
    categoryEn: 'Habits',
    titleZh: '早起比熬夜更高效吗？',
    titleEn: 'Early Birds vs. Night Owls: Who Wins Life?',
    tagsZh: ['生物钟差异', '深夜心流', '社会作息秩序'],
    tagsEn: ['Chronotypes', 'Midnight flow', 'Social schedules'],
    promptHintZh: '生物钟差异 · 深夜心流 · 社会作息秩序',
    promptHintEn: 'Chronotypes · Midnight flow · Social schedules',
  },
  {
    id: 'cats_vs_dogs',
    emoji: '🐾',
    localeScope: 'all',
    categoryZh: '生活',
    categoryEn: 'Life',
    titleZh: '猫是比狗更好的伙伴吗？',
    titleEn: 'Are Cats Actually Better Companions Than Dogs?',
    tagsZh: ['边界感', '情绪价值', '城市陪伴成本'],
    tagsEn: ['Personal space', 'Emotional warmth', 'Urban care'],
    promptHintZh: '边界感 · 情绪价值 · 城市陪伴成本',
    promptHintEn: 'Personal space · Emotional warmth · Urban care',
  },
  {
    id: 'short_video',
    emoji: '📱',
    localeScope: 'all',
    categoryZh: '科技文化',
    categoryEn: 'Media',
    titleZh: '短视频是在开阔眼界，还是在偷走专注力？',
    titleEn: 'Are Short-Form Feeds Rotting Our Attention Spans?',
    tagsZh: ['信息密度', '碎片学习', '算法成瘾'],
    tagsEn: ['Info density', 'Bite-sized learning', 'Attention economy'],
    promptHintZh: '信息密度 · 碎片学习 · 算法成瘾',
    promptHintEn: 'Info density · Bite-sized learning · Attention economy',
  },
  {
    id: 'gap_year',
    emoji: '🎒',
    localeScope: 'zh',
    categoryZh: '职场成长',
    categoryEn: 'Career',
    titleZh: '毕业或工作几年后，值得来一次 Gap Year 吗？',
    titleEn: 'Is Taking a Gap Year Worth the Risk?',
    tagsZh: ['人生容错', '简历空窗', '自我校准'],
    tagsEn: ['Life margin', 'Resume gap', 'Self-recalibration'],
    promptHintZh: '人生容错 · 简历空窗 · 自我校准',
    promptHintEn: 'Life margin · Resume gap · Self-recalibration',
  },
  {
    id: 'work_friend',
    emoji: '🤝',
    localeScope: 'zh',
    categoryZh: '社交人际',
    categoryEn: 'Social',
    titleZh: '职场里能交到真正的朋友吗？',
    titleEn: 'Can You Make Real Friends at Work?',
    tagsZh: ['利益边界', '共同经历', '离职后的关系'],
    tagsEn: ['Aligned incentives', 'Shared trenches', 'Life after leaving'],
    promptHintZh: '利益边界 · 共同经历 · 离职后的关系',
    promptHintEn: 'Aligned incentives · Shared trenches · Life after leaving',
  },
  {
    id: 'rent_or_buy',
    emoji: '🏠',
    localeScope: 'zh',
    categoryZh: '生活选择',
    categoryEn: 'Lifestyle',
    titleZh: '一辈子租房，还是咬牙买一套自己的房？',
    titleEn: 'Rent Forever or Stretch to Buy a Home?',
    tagsZh: ['流动性自由', '归属安全感', '财务杠杆'],
    tagsEn: ['Mobility', 'Sense of belonging', 'Financial leverage'],
    promptHintZh: '流动性自由 · 归属安全感 · 财务杠杆',
    promptHintEn: 'Mobility · Sense of belonging · Financial leverage',
  },
  {
    id: 'spoilers',
    emoji: '🎬',
    localeScope: 'all',
    categoryZh: '文化娱乐',
    categoryEn: 'Culture',
    titleZh: '提前知道剧透，会毁掉观影体验吗？',
    titleEn: 'Do Spoilers Actually Ruin a Great Story?',
    tagsZh: ['悬念惊喜', '细节品味', '社交同步焦虑'],
    tagsEn: ['Suspense vs. craft', 'Rewatch value', 'Social FOMO'],
    promptHintZh: '悬念惊喜 · 细节品味 · 社交同步焦虑',
    promptHintEn: 'Suspense vs. craft · Rewatch value · Social FOMO',
  },
  {
    id: 'immortality',
    emoji: '⏳',
    localeScope: 'all',
    categoryZh: '脑洞哲学',
    categoryEn: 'Philosophy',
    titleZh: '如果人类能永生，这是祝福还是诅咒？',
    titleEn: 'Would Human Immortality Be a Blessing or a Curse?',
    tagsZh: ['稀缺与意义', '记忆负担', '文明代际更替'],
    tagsEn: ['Scarcity & meaning', 'Memory weight', 'Generational renewal'],
    promptHintZh: '稀缺与意义 · 记忆负担 · 文明代际更替',
    promptHintEn: 'Scarcity & meaning · Memory weight · Generational renewal',
  },
] as const;

/**
 * Western-culture English-first debate topics (localeScope: 'en').
 */
const EN_EXCLUSIVE_TOPICS: readonly TopicDef[] = [
  {
    id: 'hot_dog_sandwich',
    emoji: '🌭',
    localeScope: 'en',
    categoryZh: '饮食',
    categoryEn: 'Food',
    titleZh: '热狗严格来说算三明治吗？',
    titleEn: 'Is a Hot Dog Technically a Sandwich?',
    tagsZh: ['面包结构', '语言习惯', '分类哲学'],
    tagsEn: ['Cube rule', 'Everyday usage', 'Food taxonomy'],
    promptHintZh: '面包结构 · 语言习惯 · 分类哲学',
    promptHintEn: 'Split-bun geometry · Everyday usage · Food taxonomy',
  },
  {
    id: 'tipping_culture',
    emoji: '💵',
    localeScope: 'en',
    categoryZh: '社会消费',
    categoryEn: 'Culture',
    titleZh: '小费文化是不是已经走得太远了？',
    titleEn: 'Has Tipping Culture Gone Too Far?',
    tagsZh: ['服务激励', '屏幕道德绑架', '底薪制度'],
    tagsEn: ['Service reward', 'iPad guilt', 'Living wages'],
    promptHintZh: '服务激励 · 屏幕道德绑架 · 底薪制度',
    promptHintEn: 'Service reward · Checkout screen guilt · Living wages',
  },
  {
    id: 'four_day_workweek',
    emoji: '🗓️',
    localeScope: 'en',
    categoryZh: '职场',
    categoryEn: 'Work',
    titleZh: '四天工作制应该成为新常态吗？',
    titleEn: 'Should a 4-Day Workweek Be the New Standard?',
    tagsZh: ['产出效率', '防止倦怠', '行业适配'],
    tagsEn: ['Output vs. hours', 'Burnout recovery', 'Service-sector reality'],
    promptHintZh: '产出效率 · 防止倦怠 · 行业适配',
    promptHintEn: 'Output vs. hours · Burnout recovery · Shift-work reality',
  },
  {
    id: 'social_media_age_ban',
    emoji: '🛡️',
    localeScope: 'en',
    categoryZh: '科技社会',
    categoryEn: 'Society',
    titleZh: '应该禁止 16 岁以下青少年使用社交媒体吗？',
    titleEn: 'Should Social Media Be Banned Under 16?',
    tagsZh: ['心理健康', '数字素养', '年龄核验隐私'],
    tagsEn: ['Teen mental health', 'Digital literacy', 'Age-gate privacy'],
    promptHintZh: '心理健康 · 数字素养 · 年龄核验隐私',
    promptHintEn: 'Teen mental health · Digital literacy · Age-check privacy',
  },
] as const;

/**
 * Full 16-topic registry across both en-US and zh-CN pools.
 */
export const ALL_DEBATE_TOPICS: readonly TopicDef[] = [
  ...DEBATE_TOPICS,
  ...EN_EXCLUSIVE_TOPICS,
];

/**
 * Compatibility alias exposing all official debate topics.
 */
export const OFFICIAL_TOPICS: readonly TopicDef[] = ALL_DEBATE_TOPICS;

const EN_TOPIC_ORDER: readonly string[] = [
  'hot_dog_sandwich',
  'pineapple_on_pizza',
  'tipping_culture',
  'ai_replaces_creativity',
  'work_from_home',
  'four_day_workweek',
  'early_bird_vs_night_owl',
  'cats_vs_dogs',
  'short_video',
  'social_media_age_ban',
  'spoilers',
  'immortality',
];

const TOPIC_BY_ID = new Map<string, TopicDef>(
  ALL_DEBATE_TOPICS.map((t) => [t.id, t])
);

const EN_TOPICS_CURATED: readonly TopicDef[] = EN_TOPIC_ORDER.map((id) =>
  TOPIC_BY_ID.get(id)
).filter((t): t is TopicDef => Boolean(t));

const ZH_TOPICS_CURATED: readonly TopicDef[] = DEBATE_TOPICS.filter(
  (t) => t.localeScope === 'all' || t.localeScope === 'zh'
);

/**
 * Returns the 12 curated topics tailored to the active locale:
 * - `en-US`: 12 Western/global hot takes (starting with Hot Dog Sandwich, no tofu pudding)
 * - `zh-CN`: 12 Chinese/global debates (including Sweet vs. Salty Tofu Pudding)
 */
export function getTopicsForLocale(locale: LocaleId): readonly TopicDef[] {
  return locale === 'zh-CN' ? ZH_TOPICS_CURATED : EN_TOPICS_CURATED;
}

export function getTopicById(id: string): TopicDef | undefined {
  return TOPIC_BY_ID.get(id);
}

export function pickRandomTopic(
  excludeId?: string | null,
  locale?: LocaleId
): TopicDef {
  const source = locale ? getTopicsForLocale(locale) : DEBATE_TOPICS;
  const pool = excludeId ? source.filter((t) => t.id !== excludeId) : source;
  const list = pool.length > 0 ? pool : source;
  return list[Math.floor(Math.random() * list.length)] ?? source[0];
}
