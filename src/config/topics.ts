export interface TopicDef {
  id: string;
  titleZh: string;
  titleEn: string;
  sideZh: string;
  sideEn: string;
}

export const DEBATE_TOPICS: readonly TopicDef[] = [
  {
    id: 'sweet_vs_salty_tofu',
    titleZh: '甜豆花还是咸豆花？',
    titleEn: 'Sweet vs. Salty Tofu Pudding',
    sideZh: '支持甜豆花才是灵魂',
    sideEn: 'Team Sweet Tofu Pudding',
  },
  {
    id: 'ai_replaces_creativity',
    titleZh: 'AI 会取代人类创造力吗？',
    titleEn: 'Will AI Replace Human Creativity?',
    sideZh: '人类创造力不可替代',
    sideEn: 'Human Creativity Is Irreplaceable',
  },
  {
    id: 'work_from_home',
    titleZh: '居家办公比坐班更好吗？',
    titleEn: 'Is Work From Home Better Than Office?',
    sideZh: '支持居家办公更高效',
    sideEn: 'Team Work From Home',
  },
  {
    id: 'cats_vs_dogs',
    titleZh: '猫是比狗更好的伙伴吗？',
    titleEn: 'Are Cats Better Companions Than Dogs?',
    sideZh: '猫派更胜一筹',
    sideEn: 'Team Cats',
  },
  {
    id: 'early_bird_vs_night_owl',
    titleZh: '早起比熬夜更高效吗？',
    titleEn: 'Early Birds vs. Night Owls',
    sideZh: '早起党更有掌控感',
    sideEn: 'Team Early Bird',
  },
  {
    id: 'pineapple_on_pizza',
    titleZh: '披萨上该不该放菠萝？',
    titleEn: 'Does Pineapple Belong on Pizza?',
    sideZh: '支持菠萝披萨的酸甜平衡',
    sideEn: 'Team Pineapple on Pizza',
  },
] as const;

export function getTopicById(id: string): TopicDef | undefined {
  return DEBATE_TOPICS.find((t) => t.id === id);
}
