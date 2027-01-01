export interface TopicDef {
  readonly id: string;
  readonly emoji: string;
  readonly categoryZh: string;
  readonly categoryEn: string;
  readonly titleZh: string;
  readonly titleEn: string;
  readonly promptHintZh: string;
  readonly promptHintEn: string;
}

/**
 * Curated official debate topics (V1.4).
 * Deliberately neutral with zero pre-assigned stance so players can argue
 * whichever angle sparks their voice. Existing 6 IDs are preserved for
 * backward compatibility with historical leaderboards & fallback prep banks.
 */
export const DEBATE_TOPICS: readonly TopicDef[] = [
  {
    id: 'sweet_vs_salty_tofu',
    emoji: '🍮',
    categoryZh: '饮食',
    categoryEn: 'Food',
    titleZh: '甜豆花还是咸豆花？',
    titleEn: 'Sweet vs. Salty Tofu Pudding',
    promptHintZh: '口味习惯 · 地域文化 · 早餐仪式感',
    promptHintEn: 'Taste habits · Regional culture · Breakfast ritual',
  },
  {
    id: 'pineapple_on_pizza',
    emoji: '🍕',
    categoryZh: '饮食',
    categoryEn: 'Food',
    titleZh: '披萨上该不该放菠萝？',
    titleEn: 'Does Pineapple Belong on Pizza?',
    promptHintZh: '酸甜平衡 · 饮食传统 · 创意融合',
    promptHintEn: 'Sweet-savory balance · Tradition · Culinary creativity',
  },
  {
    id: 'ai_replaces_creativity',
    emoji: '🤖',
    categoryZh: '科技',
    categoryEn: 'Tech',
    titleZh: 'AI 会取代人类创造力吗？',
    titleEn: 'Will AI Replace Human Creativity?',
    promptHintZh: '工具赋能 · 原创定义 · 审美与共情',
    promptHintEn: 'Tool augmentation · Originality · Taste & empathy',
  },
  {
    id: 'work_from_home',
    emoji: '💻',
    categoryZh: '职场',
    categoryEn: 'Work',
    titleZh: '居家办公比坐班更好吗？',
    titleEn: 'Is Work From Home Better Than Office?',
    promptHintZh: '通勤成本 · 协作摩擦 · 工作生活边界',
    promptHintEn: 'Commute cost · Collaboration · Work-life boundaries',
  },
  {
    id: 'early_bird_vs_night_owl',
    emoji: '🌙',
    categoryZh: '效率',
    categoryEn: 'Habits',
    titleZh: '早起比熬夜更高效吗？',
    titleEn: 'Early Birds vs. Night Owls',
    promptHintZh: '生物钟差异 · 深夜心流 · 社会作息秩序',
    promptHintEn: 'Chronotypes · Midnight flow · Social schedules',
  },
  {
    id: 'cats_vs_dogs',
    emoji: '🐾',
    categoryZh: '生活',
    categoryEn: 'Life',
    titleZh: '猫是比狗更好的伙伴吗？',
    titleEn: 'Are Cats Better Companions Than Dogs?',
    promptHintZh: '边界感 · 情绪价值 · 城市陪伴成本',
    promptHintEn: 'Personal space · Emotional warmth · Urban care',
  },
  {
    id: 'short_video',
    emoji: '📱',
    categoryZh: '科技文化',
    categoryEn: 'Media',
    titleZh: '短视频是在开阔眼界，还是在偷走专注力？',
    titleEn: 'Do Short Videos Expand Horizons or Steal Focus?',
    promptHintZh: '信息密度 · 碎片学习 · 算法成瘾',
    promptHintEn: 'Info density · Bite-sized learning · Attention economy',
  },
  {
    id: 'gap_year',
    emoji: '🎒',
    categoryZh: '职场成长',
    categoryEn: 'Career',
    titleZh: '毕业或工作几年后，值得来一次 Gap Year 吗？',
    titleEn: 'Is Taking a Gap Year Worth the Risk?',
    promptHintZh: '人生容错 · 简历空窗 · 自我校准',
    promptHintEn: 'Life margin · Resume gap · Self-recalibration',
  },
  {
    id: 'work_friend',
    emoji: '🤝',
    categoryZh: '社交人际',
    categoryEn: 'Social',
    titleZh: '职场里能交到真正的朋友吗？',
    titleEn: 'Can You Make Real Friends at Work?',
    promptHintZh: '利益边界 · 共同经历 · 离职后的关系',
    promptHintEn: 'Aligned incentives · Shared trenches · Life after leaving',
  },
  {
    id: 'rent_or_buy',
    emoji: '🏠',
    categoryZh: '生活选择',
    categoryEn: 'Lifestyle',
    titleZh: '一辈子租房，还是咬牙买一套自己的房？',
    titleEn: 'Rent Forever or Stretch to Buy a Home?',
    promptHintZh: '流动性自由 · 归属安全感 · 财务杠杆',
    promptHintEn: 'Mobility · Sense of belonging · Financial leverage',
  },
  {
    id: 'spoilers',
    emoji: '🎬',
    categoryZh: '文化娱乐',
    categoryEn: 'Culture',
    titleZh: '提前知道剧透，会毁掉观影体验吗？',
    titleEn: 'Do Spoilers Really Ruin a Great Story?',
    promptHintZh: '悬念惊喜 · 细节品味 · 社交同步焦虑',
    promptHintEn: 'Suspense vs. craft · Rewatch value · Social FOMO',
  },
  {
    id: 'immortality',
    emoji: '⏳',
    categoryZh: '脑洞哲学',
    categoryEn: 'Philosophy',
    titleZh: '如果人类能永生，这是祝福还是诅咒？',
    titleEn: 'Would Human Immortality Be a Blessing or a Curse?',
    promptHintZh: '稀缺与意义 · 记忆负担 · 文明代际更替',
    promptHintEn: 'Scarcity & meaning · Memory weight · Generational renewal',
  },
] as const;

export function getTopicById(id: string): TopicDef | undefined {
  return DEBATE_TOPICS.find((t) => t.id === id);
}

export function pickRandomTopic(excludeId?: string | null): TopicDef {
  const pool = excludeId
    ? DEBATE_TOPICS.filter((t) => t.id !== excludeId)
    : DEBATE_TOPICS;
  const list = pool.length > 0 ? pool : DEBATE_TOPICS;
  return list[Math.floor(Math.random() * list.length)] ?? DEBATE_TOPICS[0];
}
