import type {
  GuardianPrepResponse,
  TopicPrepResponse,
} from '@/ai/schemas';
import { stripSenseVoiceTags } from '@/combat-math/fillers';
import { getLocaleConfig } from '@/locales';
import type { LocaleCode } from '@/locales/types';

export interface FallbackRebuttal {
  text: string;
  tone: 'sassy' | 'curious' | 'logic';
  counterKeywords: string[];
}

const ZH_FALLBACK_REBUTTALS: readonly FallbackRebuttal[] = [
  {
    text: '这只是你的感觉吧，证据呢？',
    tone: 'logic',
    counterKeywords: ['证据', '事实', '例子', '数据'],
  },
  {
    text: '那松鼠囤松果算不算过度消费？',
    tone: 'sassy',
    counterKeywords: ['需求', '储备', '过冬', '松果', '必要'],
  },
  {
    text: '你这话听起来像刚睡醒说的！',
    tone: 'sassy',
    counterKeywords: ['清醒', '认真', '道理', '逻辑'],
  },
  {
    text: '万一大家都反着来，你不就输了？',
    tone: 'curious',
    counterKeywords: ['多数', '未必', '真理', '独立'],
  },
  {
    text: '口说无凭，举个身边的例子呀！',
    tone: 'curious',
    counterKeywords: ['例子', '比如', '身边', '经历'],
  },
  {
    text: '太绝对了吧，世界上哪有百分百？',
    tone: 'logic',
    counterKeywords: ['大部分', '核心', '趋势', '相对'],
  },
  {
    text: '树冠上的鸟儿都觉得你在画大饼！',
    tone: 'sassy',
    counterKeywords: ['行动', '落实', '现实', '做到'],
  },
  {
    text: '等等，你是不是把因果说反了？',
    tone: 'logic',
    counterKeywords: ['因为', '导致', '因果', '顺序'],
  },
  {
    text: '听着挺爽，可实际用起来会翻车吧？',
    tone: 'curious',
    counterKeywords: ['可行', '实践', '效果', '稳定'],
  },
  {
    text: '你这是幸存者偏差，我可不上当！',
    tone: 'logic',
    counterKeywords: ['普遍', '样本', '规律', '多数'],
  },
  {
    text: '如果免费送你十倍，你还会这么说？',
    tone: 'sassy',
    counterKeywords: ['原则', '一样', '坚持', '不会'],
  },
  {
    text: '哼，标准是你自己偷偷改的吧？',
    tone: 'sassy',
    counterKeywords: ['标准', '公平', '统一', '一致'],
  },
  {
    text: '道理我都懂，但快乐才是第一名！',
    tone: 'sassy',
    counterKeywords: ['长远', '价值', '幸福', '快乐'],
  },
  {
    text: '你忘了考虑预算和时间成本咯！',
    tone: 'logic',
    counterKeywords: ['成本', '时间', '效率', '划算'],
  },
  {
    text: '要是明天就变天，这结论还成立吗？',
    tone: 'curious',
    counterKeywords: ['变化', '适应', '依然', '稳定'],
  },
  {
    text: '光靠嗓门大可不算赢，松鼠不服！',
    tone: 'sassy',
    counterKeywords: ['理由', '逻辑', '观点', '说服'],
  },
  {
    text: '那只是特例，能代表整个森林吗？',
    tone: 'logic',
    counterKeywords: ['代表', '整体', '常见', '普遍'],
  },
  {
    text: '听起来像教科书，不够接地气呀！',
    tone: 'sassy',
    counterKeywords: ['生活', '日常', '体验', '真实'],
  },
  {
    text: '反过来想，不这样做也没坏处吧？',
    tone: 'curious',
    counterKeywords: ['代价', '损失', '更好', '区别'],
  },
  {
    text: '你这是偷换概念，树枝我都举起来了！',
    tone: 'sassy',
    counterKeywords: ['定义', '本质', '概念', '清楚'],
  },
  {
    text: '效率是高了，可灵魂去哪儿了？',
    tone: 'curious',
    counterKeywords: ['灵魂', '意义', '温度', '感受'],
  },
  {
    text: '万一五年前的你不同意现在的你呢？',
    tone: 'curious',
    counterKeywords: ['成长', '改变', '经验', '现在'],
  },
  {
    text: '你只夸了好处，缺点被你藏树洞了？',
    tone: 'sassy',
    counterKeywords: ['缺点', '平衡', '权衡', '利大于弊'],
  },
  {
    text: '要是所有人都这么想，世界多无聊！',
    tone: 'sassy',
    counterKeywords: ['多元', '选择', '个性', '有趣'],
  },
  {
    text: '这听着像借口，松鼠耳朵可尖着呢！',
    tone: 'sassy',
    counterKeywords: ['原因', '诚实', '客观', '理由'],
  },
  {
    text: '先别急着下结论，中间选项呢？',
    tone: 'logic',
    counterKeywords: ['平衡', '折中', '兼顾', '结合'],
  },
  {
    text: '那为什么大家嘴上同意身体很诚实？',
    tone: 'sassy',
    counterKeywords: ['习惯', '方便', '真实', '行动'],
  },
  {
    text: '你的前提就站不住脚，再想想！',
    tone: 'logic',
    counterKeywords: ['前提', '基础', '成立', '事实'],
  },
  {
    text: '这也太理想化了，风一吹就散吧？',
    tone: 'curious',
    counterKeywords: ['现实', '扎实', '经得起', '目标'],
  },
  {
    text: '哼，这不就是老一辈常念叨的那套？',
    tone: 'sassy',
    counterKeywords: ['经典', '经久', '智慧', '时代'],
  },
  {
    text: '换个场景试试，在雨天还成立吗？',
    tone: 'curious',
    counterKeywords: ['场景', '条件', '灵活', '适应'],
  },
  {
    text: '你是不是只看表面，没看底层逻辑？',
    tone: 'logic',
    counterKeywords: ['底层', '本质', '深入', '原因'],
  },
  {
    text: '如果这是对的，为什么还有人反对？',
    tone: 'curious',
    counterKeywords: ['立场', '角度', '不同', '偏好'],
  },
  {
    text: '好家伙，你连反方的话都替我说了？',
    tone: 'sassy',
    counterKeywords: ['全面', '客观', '考虑', '周全'],
  },
  {
    text: '短期看着香，长期会不会反噬呀？',
    tone: 'logic',
    counterKeywords: ['长期', '持续', '健康', '未来'],
  },
  {
    text: '这说法太温柔了，敢不敢来点狠的？',
    tone: 'sassy',
    counterKeywords: ['直接', '关键', '核心', '彻底'],
  },
  {
    text: '松果都笑掉了，这能算主要原因？',
    tone: 'sassy',
    counterKeywords: ['主要', '关键', '核心', '决定'],
  },
  {
    text: '你没给量化指标，怎么比高低呀？',
    tone: 'logic',
    counterKeywords: ['标准', '衡量', '效果', '体验'],
  },
  {
    text: '要是让你天天坚持，三天就放弃吧？',
    tone: 'sassy',
    counterKeywords: ['坚持', '习惯', '热爱', '动力'],
  },
  {
    text: '别光讲道理，打动人心才算数！',
    tone: 'curious',
    counterKeywords: ['共鸣', '情感', '体验', '温暖'],
  },
  {
    text: '这个推理跳步太大，我差点摔树下！',
    tone: 'logic',
    counterKeywords: ['步骤', '逻辑', '推导', '衔接'],
  },
  {
    text: '那你倒是说说，最坏结果是什么？',
    tone: 'curious',
    counterKeywords: ['风险', '底线', '承受', '可控'],
  },
  {
    text: '听起来头头是道，可细节经不起查！',
    tone: 'logic',
    counterKeywords: ['细节', '具体', '验证', '真实'],
  },
  {
    text: '森林议会投票表决，我投反对票！',
    tone: 'sassy',
    counterKeywords: ['支持', '理由', '说服', '赞成'],
  },
  {
    text: '你确定这不是因为自己刚好喜欢？',
    tone: 'curious',
    counterKeywords: ['客观', '体验', '适合', '喜欢'],
  },
];

const EN_FALLBACK_REBUTTALS: readonly FallbackRebuttal[] = [
  {
    text: 'Bold claim, got any real proof?',
    tone: 'logic',
    counterKeywords: ['proof', 'fact', 'example', 'data'],
  },
  {
    text: 'Sounds cozy, does it work in reality?',
    tone: 'curious',
    counterKeywords: ['real', 'work', 'result', 'practical'],
  },
  {
    text: 'Did you just flip cause and effect?',
    tone: 'logic',
    counterKeywords: ['cause', 'effect', 'reason', 'because'],
  },
  {
    text: 'Give me one concrete example then!',
    tone: 'curious',
    counterKeywords: ['example', 'story', 'case', 'time'],
  },
  {
    text: 'Wait, what about the hidden cost?',
    tone: 'logic',
    counterKeywords: ['cost', 'worth', 'value', 'time'],
  },
  {
    text: 'Even the squirrels think that is bold!',
    tone: 'sassy',
    counterKeywords: ['true', 'honest', 'solid', 'clear'],
  },
  {
    text: 'Isn’t that just survivor bias talking?',
    tone: 'logic',
    counterKeywords: ['common', 'most', 'pattern', 'normal'],
  },
  {
    text: 'Would you still agree if it rained?',
    tone: 'curious',
    counterKeywords: ['always', 'adapt', 'still', 'weather'],
  },
  {
    text: 'You hid all the downsides in a tree!',
    tone: 'sassy',
    counterKeywords: ['balance', 'trade', 'worth', 'benefit'],
  },
  {
    text: 'Too absolute! Nothing is 100 percent!',
    tone: 'logic',
    counterKeywords: ['mostly', 'core', 'trend', 'general'],
  },
  {
    text: 'Louder voice does not equal logic!',
    tone: 'sassy',
    counterKeywords: ['logic', 'reason', 'point', 'sense'],
  },
  {
    text: 'What if everyone did the opposite?',
    tone: 'curious',
    counterKeywords: ['choice', 'crowd', 'truth', 'own'],
  },
  {
    text: 'Great for today, what about long term?',
    tone: 'logic',
    counterKeywords: ['long', 'future', 'last', 'habit'],
  },
  {
    text: 'That sounds like a textbook excuse!',
    tone: 'sassy',
    counterKeywords: ['life', 'daily', 'honest', 'real'],
  },
  {
    text: 'Wait, why not mix both options?',
    tone: 'curious',
    counterKeywords: ['mix', 'both', 'balance', 'middle'],
  },
  {
    text: 'Your premise wobbles like a branch!',
    tone: 'logic',
    counterKeywords: ['base', 'fact', 'premise', 'solid'],
  },
  {
    text: 'Fast is nice, where is the soul?',
    tone: 'curious',
    counterKeywords: ['soul', 'heart', 'meaning', 'human'],
  },
  {
    text: 'Could you actually keep that up daily?',
    tone: 'sassy',
    counterKeywords: ['daily', 'habit', 'keep', 'energy'],
  },
  {
    text: 'Sure, but why do half of us disagree?',
    tone: 'curious',
    counterKeywords: ['taste', 'view', 'angle', 'prefer'],
  },
  {
    text: 'You skipped two steps in that leap!',
    tone: 'logic',
    counterKeywords: ['step', 'link', 'clear', 'follow'],
  },
  {
    text: 'Fine, what is the worst-case risk?',
    tone: 'curious',
    counterKeywords: ['risk', 'safe', 'handle', 'limit'],
  },
  {
    text: 'Acorns everywhere are shaking no!',
    tone: 'sassy',
    counterKeywords: ['yes', 'agree', 'prove', 'win'],
  },
  {
    text: 'Is that logic or just personal habit?',
    tone: 'curious',
    counterKeywords: ['habit', 'fair', 'reason', 'works'],
  },
  {
    text: 'Nice speech, now show the details!',
    tone: 'logic',
    counterKeywords: ['detail', 'clear', 'check', 'exact'],
  },
  {
    text: 'What if your past self disagreed?',
    tone: 'curious',
    counterKeywords: ['grow', 'learn', 'change', 'now'],
  },
  {
    text: 'You moved the goalpost mid-sentence!',
    tone: 'sassy',
    counterKeywords: ['rule', 'fair', 'same', 'clear'],
  },
];

export const FALLBACK_REBUTTALS: Record<LocaleCode, readonly FallbackRebuttal[]> =
  {
    'zh-CN': ZH_FALLBACK_REBUTTALS,
    'en-US': EN_FALLBACK_REBUTTALS,
  };

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickFallbackRebuttal(
  locale: LocaleCode,
  recentText?: string,
  excludeTexts?: string[]
): FallbackRebuttal {
  const pool = FALLBACK_REBUTTALS[locale];
  const excludeSet = new Set(excludeTexts ?? []);
  const available = pool.filter((item) => !excludeSet.has(item.text));
  const candidates = available.length > 0 ? available : pool;

  const trimmed = recentText ? stripSenseVoiceTags(recentText).trim() : '';
  if (trimmed) {
    const idx = hashString(`${trimmed}|${excludeSet.size}`) % candidates.length;
    return candidates[idx];
  }

  const idx = excludeSet.size % candidates.length;
  return candidates[idx];
}

function extractSummaryAndKeywords(
  locale: LocaleCode,
  recentText: string
): { summary: string; keywords: string[] } {
  const stripped = stripSenseVoiceTags(recentText).trim();
  const cfg = getLocaleConfig(locale);
  const clean = cfg.removeFillers(stripped);
  const tokens = cfg.tokenize(clean);
  const content = tokens.filter((t) => !cfg.stopUnits.has(t));

  if (locale === 'zh-CN') {
    const compactRaw = clean.replace(/\s+/g, '');
    const summary =
      compactRaw.length >= 2
        ? compactRaw.slice(0, 7)
        : stripped.replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 7) || '这件事';

    const kwSet = new Set<string>();
    if (summary.length >= 2) {
      kwSet.add(summary.slice(0, Math.min(4, summary.length)));
    }
    if (summary.length >= 4) {
      kwSet.add(summary.slice(2, Math.min(6, summary.length)));
    }
    for (const fallbackKw of ['不是', '歪曲', '断章取义', '胡说']) {
      if (kwSet.size >= 5) break;
      kwSet.add(fallbackKw);
    }
    return {
      summary,
      keywords: Array.from(kwSet).slice(0, 5),
    };
  }

  const uniqueWords = Array.from(
    new Set(content.filter((w) => w.length >= 3 && w.length <= 12))
  );
  const summary =
    uniqueWords.slice(0, 2).join(' ') ||
    tokens.slice(0, 2).join(' ') ||
    'that idea';

  const kwSet = new Set<string>();
  for (const w of uniqueWords.slice(0, 2)) {
    kwSet.add(w);
  }
  for (const fallbackKw of ['never', 'twist', 'wrong', 'meant']) {
    if (kwSet.size >= 5) break;
    kwSet.add(fallbackKw);
  }

  return {
    summary,
    keywords: Array.from(kwSet).slice(0, 5),
  };
}

export function buildFallbackStrawman(
  locale: LocaleCode,
  recentText: string
): { text: string; counterKeywords: string[] } {
  const { summary, keywords } = extractSummaryAndKeywords(locale, recentText);

  if (locale === 'zh-CN') {
    return {
      text: `所以你是说「${summary}」全都不对咯？`,
      counterKeywords: keywords,
    };
  }

  return {
    text: `So you're saying "${summary}" is totally wrong?`,
    counterKeywords: keywords,
  };
}

const TOPIC_PREP_LIBRARY: Record<
  string,
  Record<LocaleCode, TopicPrepResponse>
> = {
  sweet_vs_salty_tofu: {
    'zh-CN': {
      arguments: [
        {
          text: '豆花本是菜，加糖像甜品太奇怪！',
          counterKeywords: ['甜品', '早餐', '豆香', '顺滑'],
        },
        {
          text: '咸豆花配紫菜虾皮才叫有层次！',
          counterKeywords: ['原味', '清甜', '纯粹', '抢味'],
        },
        {
          text: '早上喝糖水不怕腻得发困吗？',
          counterKeywords: ['微甜', '能量', '清爽', '解腻'],
        },
        {
          text: '酱油辣椒油一淋，整条街都香！',
          counterKeywords: ['豆味', '盖住', '清淡', '温和'],
        },
        {
          text: '甜豆花不就是没冻住的布丁嘛？',
          counterKeywords: ['口感', '嫩滑', '传统', '姜汁'],
        },
        {
          text: '配油条吃咸的才够顶饱扛饿！',
          counterKeywords: ['搭配', '暖胃', '幸福', '满足'],
        },
        {
          text: '北方咸党人数众多，你不虚吗？',
          counterKeywords: ['口味', '南方', '灵魂', '喜欢'],
        },
      ],
      bossQuestions: [
        {
          line: '咸派有虾皮榨菜辣椒油，甜派靠啥赢？',
          counterKeywords: ['豆香', '纯粹', '口感', '灵魂'],
        },
        {
          line: '豆浆都能配咸菜，豆花为啥不能咸？',
          counterKeywords: ['嫩滑', '甜口', '早餐', '习惯'],
        },
        {
          line: '若让你只留一种甜豆花配料，选啥？',
          counterKeywords: ['红糖', '姜汁', '桂花', '糖水'],
        },
      ],
    },
    'en-US': {
      arguments: [
        {
          text: 'Tofu is savory—sugar makes it dessert!',
          counterKeywords: ['sweet', 'dessert', 'silky', 'morning'],
        },
        {
          text: 'Soy sauce and chili oil add real depth!',
          counterKeywords: ['pure', 'flavor', 'hide', 'delicate'],
        },
        {
          text: 'Sweet syrup at dawn causes a sugar crash!',
          counterKeywords: ['light', 'energy', 'gentle', 'fresh'],
        },
        {
          text: 'Savory toppings crunch while sweet is plain!',
          counterKeywords: ['ginger', 'smooth', 'simple', 'comfort'],
        },
        {
          text: 'Sweet tofu pudding is just soft custard!',
          counterKeywords: ['bean', 'aroma', 'warm', 'classic'],
        },
        {
          text: 'Salty tofu pairs better with fried dough!',
          counterKeywords: ['pair', 'balance', 'cozy', 'happy'],
        },
        {
          text: 'Half the country votes salty—convince us!',
          counterKeywords: ['taste', 'soul', 'sweet', 'love'],
        },
      ],
      bossQuestions: [
        {
          line: 'Savory brings chili and scallions—what wins for sweet?',
          counterKeywords: ['pure', 'ginger', 'silky', 'soul'],
        },
        {
          line: 'If tofu is made from beans, why mask it with sugar?',
          counterKeywords: ['lift', 'aroma', 'gentle', 'highlight'],
        },
        {
          line: 'Pick one sweet topping to defend the crown!',
          counterKeywords: ['ginger', 'syrup', 'brown', 'honey'],
        },
      ],
    },
  },
  ai_replaces_creativity: {
    'zh-CN': {
      arguments: [
        {
          text: 'AI 一秒画百张图，人类画得过吗？',
          counterKeywords: ['速度', '选择', '意图', '灵魂'],
        },
        {
          text: '模型看过全人类作品，创意比你多！',
          counterKeywords: ['重组', '体验', '原创', '生活'],
        },
        {
          text: '盲测里观众都分不清 AI 还是人！',
          counterKeywords: ['共鸣', '故事', '语境', '作者'],
        },
        {
          text: '灵感本来就是旧元素的随机组合！',
          counterKeywords: ['情感', '判断', '品味', '意义'],
        },
        {
          text: '老板只在乎便宜快，谁在乎灵魂？',
          counterKeywords: ['价值', '稀缺', '审美', '信任'],
        },
        {
          text: '摄影也没消灭绘画，只是抢了饭碗！',
          counterKeywords: ['工具', '进化', '新形式', '艺术'],
        },
        {
          text: '再过五年 AI 连你的风格都能学会！',
          counterKeywords: ['经历', '活着', '选择', '定义'],
        },
      ],
      bossQuestions: [
        {
          line: '产出速度碾压人类，创意凭啥不被取代？',
          counterKeywords: ['选择', '品味', '意义', '稀缺'],
        },
        {
          line: 'AI 也能写出催泪故事，人的独特在哪？',
          counterKeywords: ['经历', '真实', '情感', '生命'],
        },
        {
          line: '工具越强，人类创作者到底还剩什么？',
          counterKeywords: ['方向', '审美', '问题', '负责'],
        },
      ],
    },
    'en-US': {
      arguments: [
        {
          text: 'AI draws a hundred drafts in one second!',
          counterKeywords: ['speed', 'choice', 'intent', 'soul'],
        },
        {
          text: 'Models read every book—how can you beat it?',
          counterKeywords: ['lived', 'human', 'new', 'life'],
        },
        {
          text: 'Blind tests already fool half the crowd!',
          counterKeywords: ['story', 'context', 'meaning', 'author'],
        },
        {
          text: 'Isn’t creativity just remixing old ideas?',
          counterKeywords: ['taste', 'emotion', 'judge', 'vision'],
        },
        {
          text: 'Clients want cheap and fast, not soul!',
          counterKeywords: ['value', 'scarce', 'trust', 'art'],
        },
        {
          text: 'AI copies any style within five minutes!',
          counterKeywords: ['origin', 'voice', 'first', 'define'],
        },
        {
          text: 'Why pay artists when prompts are free?',
          counterKeywords: ['tool', 'craft', 'care', 'human'],
        },
      ],
      bossQuestions: [
        {
          line: 'When AI floods output, what stays scarce in art?',
          counterKeywords: ['choice', 'taste', 'meaning', 'scarce'],
        },
        {
          line: 'If AI moves people to tears, why do humans matter?',
          counterKeywords: ['lived', 'real', 'truth', 'human'],
        },
        {
          line: 'What can a human creator do that no model ever will?',
          counterKeywords: ['live', 'care', 'choose', 'own'],
        },
      ],
    },
  },
  work_from_home: {
    'zh-CN': {
      arguments: [
        {
          text: '在家穿着睡衣，摸鱼肯定停不下来！',
          counterKeywords: ['自律', '结果', '专注', '效率'],
        },
        {
          text: '不见面沟通全靠打字，误会翻倍！',
          counterKeywords: ['文档', '清晰', '异步', '语音'],
        },
        {
          text: '新人没人带，隔着屏幕怎么成长？',
          counterKeywords: ['制度', '结对', '分享', '记录'],
        },
        {
          text: '工作和家混在一起，下班都关不掉！',
          counterKeywords: ['边界', '规律', '省通勤', '平衡'],
        },
        {
          text: '没有茶水间闲聊，团队像陌生人！',
          counterKeywords: ['聚会', '信任', '产出', '尊重'],
        },
        {
          text: '老板看不见你，升职加薪怎么算？',
          counterKeywords: ['成果', '透明', '指标', '贡献'],
        },
        {
          text: '突发紧急任务，在工位一喊就搞定！',
          counterKeywords: ['打断', '深度', '流程', '配合'],
        },
      ],
      bossQuestions: [
        {
          line: '省下通勤两小时，真用来干活还是躺平？',
          counterKeywords: ['精力', '效率', '休息', '专注'],
        },
        {
          line: '全员居家办公，团队凝聚力靠什么维持？',
          counterKeywords: ['信任', '目标', '沟通', '结果'],
        },
        {
          line: '如何防止居家变成全天二十四小时待命？',
          counterKeywords: ['边界', '下班', '规则', '异步'],
        },
      ],
    },
    'en-US': {
      arguments: [
        {
          text: 'Pajamas at home just invite endless naps!',
          counterKeywords: ['focus', 'output', 'trust', 'deep'],
        },
        {
          text: 'Chat messages cause twice the confusion!',
          counterKeywords: ['clear', 'docs', 'async', 'call'],
        },
        {
          text: 'Juniors struggle to learn through a screen!',
          counterKeywords: ['pair', 'mentor', 'guide', 'notes'],
        },
        {
          text: 'Work bleeds into dinner when home is office!',
          counterKeywords: ['limit', 'commute', 'time', 'balance'],
        },
        {
          text: 'No hallway chats means zero team spirit!',
          counterKeywords: ['trust', 'meetup', 'result', 'bond'],
        },
        {
          text: 'Out of sight means out of mind for promos!',
          counterKeywords: ['merit', 'impact', 'visible', 'work'],
        },
        {
          text: 'Quick tap on a shoulder beats five chats!',
          counterKeywords: ['flow', 'quiet', 'focus', 'deep'],
        },
      ],
      bossQuestions: [
        {
          line: 'You save two commute hours—does focus really rise?',
          counterKeywords: ['energy', 'quiet', 'deep', 'focus'],
        },
        {
          line: 'Without an office, how do teams build real trust?',
          counterKeywords: ['result', 'clear', 'goal', 'trust'],
        },
        {
          line: 'How do you log off when your desk is in your bedroom?',
          counterKeywords: ['bound', 'habit', 'rule', 'close'],
        },
      ],
    },
  },
  cats_vs_dogs: {
    'zh-CN': {
      arguments: [
        {
          text: '猫喊十声都不理人，太高冷了吧！',
          counterKeywords: ['独立', '边界', '撒娇', '陪伴'],
        },
        {
          text: '狗能陪你跑步露营，猫只会躺着！',
          counterKeywords: ['安静', '宅家', '省心', '治愈'],
        },
        {
          text: '沙发抓烂杯子推倒，猫是破坏王！',
          counterKeywords: ['猫抓板', '好奇', '可爱', '训练'],
        },
        {
          text: '回家没狗摇尾巴迎接，少了热情！',
          counterKeywords: ['蹭腿', '呼噜', '慢热', '信任'],
        },
        {
          text: '猫砂盆天天铲，味道也不轻松呀！',
          counterKeywords: ['遛狗', '雨天', '干净', '省时'],
        },
        {
          text: '狗能看家护院，猫见陌生人先躲！',
          counterKeywords: ['情绪', '减压', '温暖', '陪伴'],
        },
        {
          text: '猫只把你当铲屎官，根本不把你当主人！',
          counterKeywords: ['平等', '尊重', '朋友', '信任'],
        },
      ],
      bossQuestions: [
        {
          line: '猫那么高冷独立，凭什么算更好的伙伴？',
          counterKeywords: ['边界', '平等', '治愈', '安静'],
        },
        {
          line: '忙碌上班族养猫真的比养狗更省心吗？',
          counterKeywords: ['遛狗', '独立', '省心', '空间'],
        },
        {
          line: '猫不会摇尾巴迎门，它的爱藏在哪里？',
          counterKeywords: ['呼噜', '眨眼', '蹭', '信任'],
        },
      ],
    },
    'en-US': {
      arguments: [
        {
          text: 'Cats ignore their own names all day long!',
          counterKeywords: ['space', 'calm', 'purr', 'trust'],
        },
        {
          text: 'Dogs hike and play while cats just nap!',
          counterKeywords: ['cozy', 'quiet', 'easy', 'home'],
        },
        {
          text: 'Cats push mugs off tables just for chaos!',
          counterKeywords: ['funny', 'play', 'cute', 'quirk'],
        },
        {
          text: 'No wagging tail waits for you at the door!',
          counterKeywords: ['purr', 'blink', 'bond', 'earn'],
        },
        {
          text: 'Scooping litter every day is no picnic!',
          counterKeywords: ['walk', 'rain', 'clean', 'time'],
        },
        {
          text: 'Dogs guard the house while cats hide away!',
          counterKeywords: ['calm', 'stress', 'warm', 'peace'],
        },
        {
          text: 'Cats treat humans like staff, not friends!',
          counterKeywords: ['equal', 'respect', 'friend', 'trust'],
        },
      ],
      bossQuestions: [
        {
          line: 'Cats stay aloof—what makes them better companions?',
          counterKeywords: ['equal', 'calm', 'space', 'peace'],
        },
        {
          line: 'For busy city folks, how do cats beat dogs?',
          counterKeywords: ['walk', 'easy', 'quiet', 'small'],
        },
        {
          line: 'No tail wags—how do you know a cat loves you?',
          counterKeywords: ['purr', 'blink', 'lap', 'trust'],
        },
      ],
    },
  },
  early_bird_vs_night_owl: {
    'zh-CN': {
      arguments: [
        {
          text: '深夜没人打扰，灵感全在半夜来！',
          counterKeywords: ['清晨', '安静', '专注', '清醒'],
        },
        {
          text: '闹钟响五遍起不来，早起太反人性！',
          counterKeywords: ['早睡', '节律', '习惯', '规律'],
        },
        {
          text: '晚睡才能享受属于自己的自由时间！',
          counterKeywords: ['早上', '阳光', '主动', '掌控'],
        },
        {
          text: '很多艺术家都是夜猫子，早起多无趣！',
          counterKeywords: ['健康', '精力', '持久', '状态'],
        },
        {
          text: '起太早下午三点就犯困，效率崩盘！',
          counterKeywords: ['午休', '睡眠', '充足', '稳定'],
        },
        {
          text: '社交聚餐都在晚上，早睡没朋友！',
          counterKeywords: ['周末', '平衡', '质量', '身体'],
        },
        {
          text: '生物钟天生不同，别强行吹早起！',
          counterKeywords: ['阳光', '节奏', '白天', '高效'],
        },
      ],
      bossQuestions: [
        {
          line: '深夜同样安静，清晨凭什么比熬夜强？',
          counterKeywords: ['精力', '清醒', '健康', '阳光'],
        },
        {
          line: '早起如果只换来下午犯困，算高效吗？',
          counterKeywords: ['早睡', '睡眠', '节奏', '持久'],
        },
        {
          line: '夜猫子说自由在半夜，早起党的自由在哪？',
          counterKeywords: ['清晨', '掌控', '主动', '安静'],
        },
      ],
    },
    'en-US': {
      arguments: [
        {
          text: 'Midnight is quiet—best ideas arrive late!',
          counterKeywords: ['dawn', 'quiet', 'fresh', 'clear'],
        },
        {
          text: 'Fighting five alarms feels painfully unnatural!',
          counterKeywords: ['sleep', 'habit', 'early', 'cycle'],
        },
        {
          text: 'Late night is the only true me-time left!',
          counterKeywords: ['dawn', 'own', 'peace', 'start'],
        },
        {
          text: 'Famous creatives thrive at 2 AM, not 6 AM!',
          counterKeywords: ['health', 'steady', 'sharp', 'focus'],
        },
        {
          text: 'Waking early just causes a 3 PM crash!',
          counterKeywords: ['rest', 'sleep', 'nap', 'pace'],
        },
        {
          text: 'Dinners happen late—early birds miss fun!',
          counterKeywords: ['week', 'health', 'value', 'mood'],
        },
        {
          text: 'Body clocks differ—why praise sunrise?',
          counterKeywords: ['sun', 'day', 'light', 'rhythm'],
        },
      ],
      bossQuestions: [
        {
          line: 'Midnight is quiet too—why does morning beat it?',
          counterKeywords: ['fresh', 'health', 'sharp', 'sun'],
        },
        {
          line: 'If early birds crash by afternoon, where is the gain?',
          counterKeywords: ['sleep', 'rest', 'early', 'steady'],
        },
        {
          line: 'Night owls claim freedom at midnight—what do you claim?',
          counterKeywords: ['calm', 'lead', 'dawn', 'control'],
        },
      ],
    },
  },
  pineapple_on_pizza: {
    'zh-CN': {
      arguments: [
        {
          text: '水果烤热了出水，饼底全泡软了！',
          counterKeywords: ['烤干', '果香', '焦糖', '火候'],
        },
        {
          text: '意大利厨师看到都要气到拍桌子！',
          counterKeywords: ['创新', '融合', '好吃', '自由'],
        },
        {
          text: '芝士咸香配酸甜果肉太违和了吧！',
          counterKeywords: ['解腻', '酸甜', '平衡', '层次'],
        },
        {
          text: '那干脆往披萨上放西瓜和草莓咯？',
          counterKeywords: ['酸度', '烤肉', '火腿', '搭配'],
        },
        {
          text: '菠萝放进披萨就是热带抢戏王！',
          counterKeywords: ['清新', '提味', '亮点', '多汁'],
        },
        {
          text: '传统玛格丽特明明已经够完美了！',
          counterKeywords: ['多元', '选择', '口味', '丰富'],
        },
        {
          text: '热水果咬下去发酸，谁受得了呀！',
          counterKeywords: ['烤甜', '果酸', '香甜', '开胃'],
        },
      ],
      bossQuestions: [
        {
          line: '芝士培根已经很香，菠萝不是添乱吗？',
          counterKeywords: ['解腻', '平衡', '酸甜', '层次'],
        },
        {
          line: '热菠萝都能上披萨，那苹果香蕉行不行？',
          counterKeywords: ['酸度', '烤肉', '火腿', '风味'],
        },
        {
          line: '面对传统派抗议，你如何为菠萝正名？',
          counterKeywords: ['融合', '创新', '美味', '自由'],
        },
      ],
    },
    'en-US': {
      arguments: [
        {
          text: 'Hot wet fruit turns the crust all soggy!',
          counterKeywords: ['roast', 'sweet', 'crisp', 'juice'],
        },
        {
          text: 'Italian chefs would faint on the spot!',
          counterKeywords: ['fusion', 'new', 'taste', 'rule'],
        },
        {
          text: 'Sweet fruit clashes with salty melted cheese!',
          counterKeywords: ['cut', 'acid', 'balance', 'rich'],
        },
        {
          text: 'Next you will put watermelon on pizza too!',
          counterKeywords: ['tart', 'ham', 'pair', 'tang'],
        },
        {
          text: 'Pineapple steals every bite from the sauce!',
          counterKeywords: ['bright', 'lift', 'fresh', 'pop'],
        },
        {
          text: 'Classic pepperoni already perfected pizza!',
          counterKeywords: ['choice', 'fun', 'mix', 'bold'],
        },
        {
          text: 'Warm sour fruit simply feels wrong to eat!',
          counterKeywords: ['grill', 'sweet', 'savory', 'good'],
        },
      ],
      bossQuestions: [
        {
          line: 'Cheese and ham are rich—how does pineapple help?',
          counterKeywords: ['cut', 'balance', 'acid', 'fresh'],
        },
        {
          line: 'If pineapple belongs, why not apples or grapes?',
          counterKeywords: ['tart', 'ham', 'roast', 'acid'],
        },
        {
          line: 'Traditionalists protest—how do you defend sweet pizza?',
          counterKeywords: ['fusion', 'taste', 'joy', 'free'],
        },
      ],
    },
  },
};

function resolveTopicKey(topicIdOrTitle: string): string | null {
  const normalized = topicIdOrTitle.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized in TOPIC_PREP_LIBRARY) return normalized;

  if (/豆花|tofu/.test(normalized)) return 'sweet_vs_salty_tofu';
  if (/ai|创造|creativ/.test(normalized)) return 'ai_replaces_creativity';
  if (/居家|办公|remote|home|office/.test(normalized)) return 'work_from_home';
  if (/猫|狗|cat|dog/.test(normalized)) return 'cats_vs_dogs';
  if (/早起|熬夜|early|night|owl/.test(normalized)) {
    return 'early_bird_vs_night_owl';
  }
  if (/披萨|菠萝|pizza|pineapple/.test(normalized)) {
    return 'pineapple_on_pizza';
  }
  return null;
}

export function getFallbackTopicPrep(
  topicIdOrTitle: string,
  locale: LocaleCode
): TopicPrepResponse {
  const matchedKey = resolveTopicKey(topicIdOrTitle);
  if (matchedKey) {
    return TOPIC_PREP_LIBRARY[matchedKey][locale];
  }

  const label = topicIdOrTitle.trim().slice(0, 14) || (locale === 'zh-CN' ? '这个议题' : 'this topic');
  if (locale === 'zh-CN') {
    return {
      arguments: [
        {
          text: `关于「${label}」，你的证据够硬吗？`,
          counterKeywords: ['证据', '事实', '例子', '理由'],
        },
        {
          text: '你只说了好处，隐藏代价怎么算？',
          counterKeywords: ['代价', '平衡', '值得', '利大于弊'],
        },
        {
          text: '如果反过来想，对方也有道理吧？',
          counterKeywords: ['角度', '核心', '本质', '更重要'],
        },
        {
          text: '短期看着不错，长期还能成立吗？',
          counterKeywords: ['长期', '持续', '未来', '稳定'],
        },
        {
          text: '这只是少数人的体验，能代表大众？',
          counterKeywords: ['普遍', '多数', '常见', '规律'],
        },
        {
          text: '换个生活场景，这观点不会失效？',
          counterKeywords: ['适应', '灵活', '依然', '成立'],
        },
        {
          text: '说到底，这不还是个人偏爱嘛？',
          counterKeywords: ['客观', '价值', '标准', '意义'],
        },
      ],
      bossQuestions: [
        {
          line: `围绕「${label}」，你最核心的理由是什么？`,
          counterKeywords: ['核心', '本质', '因为', '价值'],
        },
        {
          line: '如果反对派举出反例，你打算怎么回应？',
          counterKeywords: ['反例', '整体', '主流', '依然'],
        },
        {
          line: '最后一问：用一句话总结你的立场！',
          counterKeywords: ['所以', '选择', '关键', '重要'],
        },
      ],
    };
  }

  return {
    arguments: [
      {
        text: `On "${label}", where is your strongest proof?`,
        counterKeywords: ['proof', 'fact', 'reason', 'case'],
      },
      {
        text: 'You praised benefits—what about the hidden cost?',
        counterKeywords: ['cost', 'worth', 'balance', 'value'],
      },
      {
        text: 'Doesn’t the other side have a fair point too?',
        counterKeywords: ['core', 'bigger', 'matter', 'weight'],
      },
      {
        text: 'Nice short-term win, will it last long term?',
        counterKeywords: ['long', 'future', 'last', 'steady'],
      },
      {
        text: 'One anecdote is cute—does it hold broadly?',
        counterKeywords: ['most', 'common', 'wide', 'trend'],
      },
      {
        text: 'Change the setting and that logic falls apart!',
        counterKeywords: ['adapt', 'still', 'hold', 'solid'],
      },
      {
        text: 'Isn’t this just personal taste in disguise?',
        counterKeywords: ['fair', 'clear', 'value', 'truth'],
      },
    ],
    bossQuestions: [
      {
        line: `About "${label}", what is your single strongest pillar?`,
        counterKeywords: ['core', 'reason', 'value', 'truth'],
      },
      {
        line: 'How do you answer the toughest counterexample?',
        counterKeywords: ['rare', 'rule', 'most', 'still'],
      },
      {
        line: 'Final test: sum up your stance in one sharp line!',
        counterKeywords: ['choice', 'key', 'matter', 'win'],
      },
    ],
  };
}

const GUARDIAN_GENERIC_QUESTIONS: Record<
  LocaleCode,
  readonly GuardianPrepResponse[]
> = {
  'zh-CN': [
    {
      line: '站住！你刚才说得热闹，最核心的一句是啥？',
      counterKeywords: ['核心', '重点', '主要', '本质'],
    },
    {
      line: '哼，若把你的观点反过来说，你能驳倒吗？',
      counterKeywords: ['反过来', '因为', '不成立', '事实'],
    },
    {
      line: '云顶风大，敢不敢举个亲身经历证明自己？',
      counterKeywords: ['经历', '记得', '一次', '身边'],
    },
    {
      line: '你说了一路，到底解决了什么真实问题？',
      counterKeywords: ['解决', '帮助', '效果', '改变'],
    },
    {
      line: '本王听见了好多情绪，冷静后的理由呢？',
      counterKeywords: ['理性', '理由', '逻辑', '客观'],
    },
    {
      line: '要是森林里一半动物反对你，你怎么说服？',
      counterKeywords: ['说服', '大家', '共赢', '理解'],
    },
    {
      line: '给你的观点打个比方，让小鹦鹉也听懂！',
      counterKeywords: ['就像', '好比', '比如', '一样'],
    },
    {
      line: '如果十年后再回头看，你还会坚持今天的话？',
      counterKeywords: ['坚持', '时间', '依然', '未来'],
    },
    {
      line: '别绕弯子，你最担心的反面情况是什么？',
      counterKeywords: ['担心', '风险', '代价', '避免'],
    },
    {
      line: '若只能留一个关键词刻在树顶，你选哪个？',
      counterKeywords: ['选择', '自由', '真实', '热爱'],
    },
    {
      line: '光说理想可过不了关，落地第一步怎么走？',
      counterKeywords: ['第一步', '行动', '开始', '做到'],
    },
    {
      line: '哼，这番话是你自己想的，还是听来的？',
      counterKeywords: ['自己', '思考', '体会', '亲身'],
    },
  ],
  'en-US': [
    {
      line: 'Halt! What is the single core point behind your climb?',
      counterKeywords: ['core', 'main', 'point', 'truth'],
    },
    {
      line: 'Flip your own claim around—can you defeat it?',
      counterKeywords: ['false', 'fail', 'because', 'fact'],
    },
    {
      line: 'Prove your words with one real memory from your life!',
      counterKeywords: ['time', 'life', 'story', 'real'],
    },
    {
      line: 'Great energy, now what real problem does this solve?',
      counterKeywords: ['solve', 'help', 'fix', 'change'],
    },
    {
      line: 'Strip away the hype—what pure logic stays standing?',
      counterKeywords: ['logic', 'clear', 'reason', 'fact'],
    },
    {
      line: 'Half the forest disagrees—how do you win them over?',
      counterKeywords: ['fair', 'share', 'trust', 'both'],
    },
    {
      line: 'Explain your stance with a vivid metaphor right now!',
      counterKeywords: ['like', 'same', 'image', 'kind'],
    },
    {
      line: 'Ten years from now, will your stance still hold true?',
      counterKeywords: ['still', 'future', 'last', 'true'],
    },
    {
      line: 'Be honest: what is the biggest risk in your view?',
      counterKeywords: ['risk', 'cost', 'limit', 'care'],
    },
    {
      line: 'Carve one word on the treetop—which word defines you?',
      counterKeywords: ['choice', 'truth', 'heart', 'free'],
    },
    {
      line: 'Skip theory—what is step one in the real world?',
      counterKeywords: ['first', 'start', 'step', 'action'],
    },
    {
      line: 'Did you test this yourself, or just borrow a slogan?',
      counterKeywords: ['tried', 'lived', 'test', 'own'],
    },
  ],
};

export function getFallbackGuardianQuestion(
  locale: LocaleCode,
  recentUtterances?: string[]
): GuardianPrepResponse {
  const valid = (recentUtterances ?? [])
    .map((u) => stripSenseVoiceTags(u).trim())
    .filter((u) => u.length >= 6);

  if (valid.length > 0) {
    // Pick the longest recent utterance for a richer quotation
    const best = [...valid].sort((a, b) => b.length - a.length)[0];
    const { summary, keywords } = extractSummaryAndKeywords(locale, best);

    if (locale === 'zh-CN') {
      const mergedKw = Array.from(
        new Set([...keywords, '因为', '其实', '证明', '道理'])
      ).slice(0, 5);
      return {
        line: `你刚才说「${summary}」，那反过来怎么解释？`,
        counterKeywords: mergedKw,
      };
    }

    const mergedKw = Array.from(
      new Set([...keywords, 'because', 'prove', 'real', 'point'])
    ).slice(0, 5);
    return {
      line: `You said "${summary}"—how do you prove that holds up?`,
      counterKeywords: mergedKw,
    };
  }

  const list = GUARDIAN_GENERIC_QUESTIONS[locale];
  const idx = (recentUtterances?.length ?? 0) % list.length;
  return list[idx];
}
