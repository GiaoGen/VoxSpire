import type { LocaleCode } from '@/locales/types';

export interface AdhdJudgePayload {
  seedWord: string;
  chain: string[];
  domainsVisited: string[];
  pendingRejectedTarget: string | null;
  recentUtterances: string[];
  locale: LocaleCode;
}

export interface AdhdJudgeDecision {
  /** 'valid_jump' | 'logic_break' | 'orbit_stay' | 'comeback' */
  verdict: 'valid_jump' | 'logic_break' | 'orbit_stay' | 'comeback';
  newNode: string | null;
  domain: string;
  logicScore: number; // 0..100
  driftFromSeed: number; // 0..100
  stepNovelty: number; // 0..100
  bridgeSummary: string;
  rejectedTarget?: string | null;
  isNewDomain: boolean;
  source: 'llm' | 'fallback';
}

export interface AdhdJumpScoreResult {
  points: number;
  streakMult: number;
  domainMult: number;
  comebackMult: number;
}

/**
 * Computes the reward score for a validated ADHD mind-drift jump:
 * Farther semantic drift from the seed word + stricter logic + new knowledge domain
 * + active streak + epic comeback multiplier = huge dopamine payout!
 */
export function computeAdhdJumpScore(params: {
  driftFromSeed: number;
  logicScore: number;
  streak: number;
  isNewDomain: boolean;
  isComeback: boolean;
  difficultyScoreMult?: number;
}): AdhdJumpScoreResult {
  const drift = Math.max(0, Math.min(100, params.driftFromSeed));
  const logic = Math.max(0, Math.min(100, params.logicScore));
  const logicFactor = 0.75 + (logic / 100) * 0.5; // 0.75..1.25
  const driftMult = 1 + (drift / 38) * (drift >= 70 ? 1.25 : 1.0); // 1.0..4.3x!
  const streakMult = Number(
    Math.min(2.6, 1 + Math.max(0, params.streak - 1) * 0.22).toFixed(2)
  );
  const domainMult = params.isNewDomain ? 1.38 : 1.0;
  const comebackMult = params.isComeback ? 2.0 : 1.0;
  const diffMult = Math.max(0.8, params.difficultyScoreMult ?? 1.0);

  const raw =
    120 *
    driftMult *
    logicFactor *
    streakMult *
    domainMult *
    comebackMult *
    diffMult;

  return {
    points: Math.max(40, Math.round(raw)),
    streakMult,
    domainMult,
    comebackMult,
  };
}

/**
 * Orbit decay factor when the player lingers inside the same topic cluster
 * without drifting outward.
 */
export function computeOrbitDecayMult(orbitCount: number): number {
  if (orbitCount <= 0) return 1.0;
  if (orbitCount === 1) return 0.65;
  if (orbitCount === 2) return 0.35;
  return 0.18;
}

interface DomainBucket {
  domainZh: string;
  domainEn: string;
  keywords: readonly string[];
}

const ASCII_KEYWORD_RE = /^[a-z0-9\s'-]+$/i;

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAsciiKeyword(kw: string): boolean {
  return ASCII_KEYWORD_RE.test(kw);
}

const DOMAIN_BUCKETS: readonly DomainBucket[] = [
  {
    domainZh: '饮食',
    domainEn: 'Food',
    keywords: ['咖啡', '美式', '拿铁', '茶', '奶茶', '火锅', '饺子', '泡面', '吃', '喝', '苦', '甜', '辣', '香蕉', '爆米花', '关东煮', '食材', '发酵', 'coffee', 'food', 'eat', 'drink', 'tea', 'spicy', 'sweet', 'pizza', 'waffle', 'sourdough', 'hot dog'],
  },
  {
    domainZh: '职场与日常',
    domainEn: 'Daily & Work',
    keywords: ['熬夜', '加班', '通勤', '地铁', '闹钟', '拖延', '上班', '工资', '快递', '袜子', '洗衣机', '雨伞', '镜子', '椅子', '耳机', '打结', 'work', 'sleep', 'commute', 'sock', 'laundry', 'alarm', 'office', 'ikea', 'hotel'],
  },
  {
    domainZh: '动物与生物',
    domainEn: 'Biology',
    keywords: ['猫', '狗', '老虎', '蚊子', '飞蛾', '候鸟', '恐龙', '进化', '基因', '大脑', '多巴胺', '痛觉', '生物钟', '细胞', '神经', '仙人掌', '植物', '生态', 'cat', 'dog', 'animal', 'brain', 'evolution', 'dna', 'dopamine', 'biology', 'flamingo', 'yeast'],
  },
  {
    domainZh: '天文与物理',
    domainEn: 'Physics & Cosmos',
    keywords: ['黑洞', '火星', '宇宙', '重力', '引力', '太阳', '月亮', '极光', '光速', '量子', '相对论', '熵增', '压强', '核聚变', '磁场', '波长', '航天', '宇航员', '戴森球', '太空', 'space', 'mars', 'black hole', 'gravity', 'quantum', 'physics', 'universe', 'sun', 'entropy'],
  },
  {
    domainZh: '历史与地理',
    domainEn: 'History & Geo',
    keywords: ['秦始皇', '长城', '丝绸之路', '罗马', '埃及', '航海', '工业革命', '冰河世纪', '沙漠', '北欧', '极昼', '深海', '洋流', '战争', '古代', '朝代', '图书馆', 'history', 'ancient', 'egypt', 'ocean', 'desert', 'war', 'empire', 'geography', 'roman'],
  },
  {
    domainZh: '科技与数学',
    domainEn: 'Tech & Math',
    keywords: ['代码', '电脑', '算法', 'ai', '人工智能', '机器人', '诺基亚', '蓝牙', '芯片', '数学', '拓扑', '概率', '几何', '织布机', '造纸', '机械', '冻干', '无线', 'tech', 'code', 'algorithm', 'robot', 'math', 'computer', 'software', 'internet'],
  },
  {
    domainZh: '哲学与心理',
    domainEn: 'Philosophy & Mind',
    keywords: ['孤独', '焦虑', '时间', '记忆', '命运', '自由', '意义', '存在', '禅修', '功德', '强迫症', '社恐', '错视', '墨菲定律', '薛定谔', '本质', '哲学', '心理', 'philosophy', 'time', 'memory', 'mind', 'anxiety', 'meaning', 'paradox', 'psychology'],
  },
  {
    domainZh: '艺术与影视',
    domainEn: 'Culture & Media',
    keywords: ['电影', '三体', '小说', '音乐', '唱歌', '游戏', '跑团', '乐高', '美学', '故事', '童话', '港片', '科幻', '诗歌', 'movie', 'music', 'game', 'story', 'art', 'scifi', 'book', 'meme', 'cinema'],
  },
];

interface CompiledKeyword {
  readonly raw: string;
  readonly asciiRegex: RegExp | null;
}

interface CompiledDomainBucket {
  readonly domainZh: string;
  readonly domainEn: string;
  readonly keywords: readonly CompiledKeyword[];
}

const COMPILED_DOMAIN_BUCKETS: readonly CompiledDomainBucket[] = DOMAIN_BUCKETS.map(
  (bucket) => ({
    domainZh: bucket.domainZh,
    domainEn: bucket.domainEn,
    keywords: bucket.keywords.map((kw) => ({
      raw: kw,
      asciiRegex: isAsciiKeyword(kw)
        ? new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i')
        : null,
    })),
  })
);

const ZH_BRIDGE_MARKERS = [
  '因为', '所以', '就像', '好像', '其实', '本质', '想起', '想到', '导致',
  '于是', '因此', '类似', '比如', '顺着', '换句话说', '如果', '但是', '不过',
  '进而', '演化', '联系', '一样', '变成', '让我想', '说到', '其实就', '就像把',
];

const EN_BRIDGE_MARKERS = [
  'because', 'so', 'like', 'just like', 'reminds me', 'actually',
  'which leads', 'leads to', 'therefore', 'similar', 'for example',
  'speaking of', 'turns into', 'connected', 'essentially', 'if you think',
  'which means', 'makes me think',
];

const EN_BRIDGE_REGEXES: readonly RegExp[] = EN_BRIDGE_MARKERS.map(
  (marker) => new RegExp(`\\b${escapeRegex(marker)}\\b`, 'i')
);

const EN_NODE_STOP_WORDS: ReadonlySet<string> = new Set([
  'that', 'this', 'with', 'from', 'have', 'been', 'were', 'they', 'them',
  'their', 'there', 'then', 'than', 'what', 'when', 'where', 'which',
  'while', 'about', 'into', 'over', 'after', 'before', 'just', 'very',
  'really', 'actually', 'because', 'therefore', 'similar', 'example',
  'think', 'makes', 'reminds', 'means', 'leads', 'turns', 'speaking',
  'would', 'could', 'should', 'your', 'some', 'more', 'most', 'much',
  'many', 'only', 'also', 'even', 'still', 'well', 'here', 'like',
]);

function detectDomainAndConcept(
  text: string,
  locale: LocaleCode
): { domain: string; matchedKeyword: string | null } {
  const lower = text.toLowerCase();
  for (const bucket of COMPILED_DOMAIN_BUCKETS) {
    for (const kw of bucket.keywords) {
      const matched = kw.asciiRegex
        ? kw.asciiRegex.test(text)
        : lower.includes(kw.raw);
      if (matched) {
        return {
          domain: locale === 'en-US' ? bucket.domainEn : bucket.domainZh,
          matchedKeyword: kw.raw,
        };
      }
    }
  }
  return {
    domain: locale === 'en-US' ? 'General' : '生活联想',
    matchedKeyword: null,
  };
}

function extractFallbackNode(
  text: string,
  matchedKeyword: string | null,
  locale: LocaleCode
): string {
  if (matchedKeyword && matchedKeyword.length >= 2) {
    if (locale === 'en-US' || isAsciiKeyword(matchedKeyword)) {
      return matchedKeyword.slice(0, 24).trim();
    }
    return matchedKeyword.slice(0, 6);
  }
  const cleaned = text
    .replace(/[\s,.;:!?，。！？、~～"'“”‘’()（）]/g, ' ')
    .trim();
  if (locale === 'en-US') {
    const words = cleaned
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !EN_NODE_STOP_WORDS.has(w.toLowerCase()));
    const fallbackWords = cleaned.split(/\s+/).filter((w) => w.length >= 4);
    const chosen =
      words[words.length - 1] ??
      fallbackWords[fallbackWords.length - 1] ??
      cleaned.slice(0, 24);
    return chosen.slice(0, 24).trim() || 'Idea';
  }
  const cjkChunks = cleaned.match(/[\u4e00-\u9fff]{2,5}/g);
  if (cjkChunks && cjkChunks.length > 0) {
    return cjkChunks[cjkChunks.length - 1].slice(0, 5);
  }
  return cleaned.slice(0, 6) || '新念头';
}

/**
 * Deterministic local fallback evaluator for ADHD Mode when no LLM API key is
 * configured or when network fails. Checks bridge reasoning cues, domain shifts,
 * backtracking, and epic comebacks so the mode stays 100% playable offline.
 */
export function evaluateAdhdFallback(
  payload: AdhdJudgePayload
): AdhdJudgeDecision {
  const combined = payload.recentUtterances.join(' ').trim();
  const lower = combined.toLowerCase();
  const isEn = payload.locale === 'en-US';
  const lastNode =
    payload.chain[payload.chain.length - 1] ?? payload.seedWord;

  const hasBridge = isEn
    ? EN_BRIDGE_REGEXES.some((re) => re.test(combined))
    : ZH_BRIDGE_MARKERS.some((m) => lower.includes(m));
  const charLen = combined.replace(/\s+/g, '').length;
  const wordCount = combined.split(/\s+/).filter(Boolean).length;

  const { domain, matchedKeyword } = detectDomainAndConcept(
    combined,
    payload.locale
  );
  const candidateNode = extractFallbackNode(
    combined,
    matchedKeyword,
    payload.locale
  );
  const isNewDomain = !payload.domainsVisited.includes(domain);

  const normalizedChain = payload.chain.map((n) => n.toLowerCase());
  const alreadyVisitedNode = normalizedChain.includes(
    candidateNode.toLowerCase()
  );

  // Check if player is trying to redeem a previously rejected logic break
  const hasSufficientComebackLength = isEn ? wordCount >= 3 : charLen >= 10;
  if (
    payload.pendingRejectedTarget &&
    hasBridge &&
    hasSufficientComebackLength
  ) {
    const drift = Math.min(
      98,
      Math.round(35 + payload.chain.length * 12 + (isNewDomain ? 16 : 6))
    );
    return {
      verdict: 'comeback',
      newNode: payload.pendingRejectedTarget,
      domain,
      logicScore: 86,
      driftFromSeed: drift,
      stepNovelty: 82,
      bridgeSummary: isEn
        ? `Clutch Save! Bridged back to "${payload.pendingRejectedTarget}"!`
        : `神级圆场！把「${payload.pendingRejectedTarget}」的逻辑圆回来了！`,
      isNewDomain,
      source: 'fallback',
    };
  }

  // Short abrupt jump into a totally new domain without any logical bridge connector -> LOGIC BREAK!
  const isLowDensityAbrupt = isEn ? wordCount < 5 : charLen < 16;
  if (isNewDomain && !hasBridge && isLowDensityAbrupt) {
    return {
      verdict: 'logic_break',
      newNode: null,
      domain,
      logicScore: 32,
      driftFromSeed: Math.min(90, payload.chain.length * 10),
      stepNovelty: 75,
      bridgeSummary: isEn
        ? `Abrupt jump from "${lastNode}" to "${candidateNode}" without explaining the link!`
        : `硬跳警告：还没解释「${lastNode}」和「${candidateNode}」之间的联系！`,
      rejectedTarget: candidateNode,
      isNewDomain: false,
      source: 'fallback',
    };
  }

  // Staying inside the exact same node / no fresh concept -> ORBIT STAY
  if (
    alreadyVisitedNode ||
    candidateNode.toLowerCase() === lastNode.toLowerCase()
  ) {
    return {
      verdict: 'orbit_stay',
      newNode: null,
      domain,
      logicScore: 68,
      driftFromSeed: Math.min(85, Math.max(10, (payload.chain.length - 1) * 11)),
      stepNovelty: 18,
      bridgeSummary: isEn
        ? `Still orbiting around "${lastNode}" — drift somewhere bolder!`
        : `还在「${lastNode}」附近打转，试着顺着逻辑跳去新领域！`,
      isNewDomain: false,
      source: 'fallback',
    };
  }

  // Valid logical drift!
  const stepJump = isNewDomain ? 17 : 10;
  const driftFromSeed = Math.min(
    99,
    Math.round(14 + payload.chain.length * 11 + stepJump)
  );
  const logicScore = hasBridge ? 84 : 68;

  return {
    verdict: 'valid_jump',
    newNode: candidateNode,
    domain,
    logicScore,
    driftFromSeed,
    stepNovelty: isNewDomain ? 82 : 62,
    bridgeSummary: isEn
      ? `Smooth drift from "${lastNode}" to "${candidateNode}" (${domain})`
      : `由「${lastNode}」顺滑发散到「${candidateNode}」`,
    isNewDomain,
    source: 'fallback',
  };
}
