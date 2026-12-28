import { analyzeUtterance, NoveltyHistory } from '@/combat-math/density';
import { evaluateLocalWow } from '@/combat-math/localWow';
import type { GameMode } from '@/game/core/types';
import { getLocaleConfig } from '@/locales';
import type { LocaleCode } from '@/locales/types';

export interface ContentEvalResult {
  densityScore: number; // 0..25
  depthScore: number; // 0..35
  originalityScore: number; // 0..20
  relevanceScore: number; // 0..20
  totalQuality: number; // 0..100
  highlightTag: string; // <= 16 chars
}

export interface ContentValuationDimensions {
  density: number; // 0..100
  depth: number; // 0..100
  coherence: number; // 0..100
  wit: number; // 0..100
}

export interface LocalContentEvalOptions {
  locale: LocaleCode;
  mode?: GameMode;
  topic?: string | null;
}

const ZH_DEPTH_CONNECTORS = [
  '因为',
  '所以',
  '但是',
  '不过',
  '其实',
  '本质',
  '如果',
  '反而',
  '证明',
  '因此',
  '比如',
  '例如',
  '换句话说',
  '核心',
  '逻辑',
  '代价',
  '前提',
  '对比',
  '不仅仅',
  '而是',
  '恰恰相反',
];

const EN_DEPTH_CONNECTORS = [
  'because',
  'however',
  'actually',
  'instead',
  'therefore',
  'although',
  'whereas',
  'essence',
  'essentially',
  'proves',
  'evidence',
  'example',
  'contrary',
  'tradeoff',
  'rather than',
  'not just',
  'means that',
  'leads to',
];

const ZH_ORIGINALITY_MARKERS = [
  '就像',
  '好比',
  '仿佛',
  '宛如',
  '简直',
  '笑死',
  '反转',
  '干脆',
  '记得',
  '那天',
  '去年',
  '小时候',
  '凌晨',
  '故事',
];

const EN_ORIGINALITY_MARKERS = [
  'like a',
  'imagine',
  'plot twist',
  'remember',
  'yesterday',
  'last winter',
  'metaphor',
  'basically like',
  'turns out',
  'hilarious',
  'story',
];

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function countMarkerHits(text: string, markers: readonly string[]): number {
  const lower = text.toLowerCase();
  let hits = 0;
  for (let i = 0; i < markers.length; i++) {
    if (lower.includes(markers[i])) {
      hits += 1;
    }
  }
  return hits;
}

function extractTopicKeywords(topic: string, locale: LocaleCode): string[] {
  const clean = topic
    .replace(/[？?！!，,。.\s/·vsVS：:（）()]+/g, ' ')
    .trim()
    .toLowerCase();
  if (!clean) return [];
  if (locale === 'en-US') {
    return clean
      .split(/\s+/)
      .filter((w) => w.length >= 3 && w !== 'and' && w !== 'the' && w !== 'for');
  }
  const tokens: string[] = [];
  const compact = clean.replace(/\s+/g, '');
  for (let i = 0; i + 2 <= compact.length; i++) {
    tokens.push(compact.slice(i, i + 2));
  }
  return Array.from(new Set(tokens));
}

function pickHighlightTag(
  evalParts: {
    densityScore: number;
    depthScore: number;
    originalityScore: number;
    relevanceScore: number;
    totalQuality: number;
  },
  locale: LocaleCode,
  mode: GameMode
): string {
  if (evalParts.totalQuality < 35) return '';
  const isEn = locale === 'en-US';

  const ratios = [
    {
      key: 'depth',
      ratio: evalParts.depthScore / 35,
      zh: evalParts.totalQuality >= 75 ? '深度洞察' : '逻辑清晰',
      en: evalParts.totalQuality >= 75 ? 'Deep Insight' : 'Clear Logic',
    },
    {
      key: 'originality',
      ratio: evalParts.originalityScore / 20,
      zh: '妙语类比',
      en: 'Vivid Wit',
    },
    {
      key: 'relevance',
      ratio: evalParts.relevanceScore / 20,
      zh: mode === 'topic' ? '犀利论证' : '连贯表达',
      en: mode === 'topic' ? 'Sharp Point' : 'Great Flow',
    },
    {
      key: 'density',
      ratio: evalParts.densityScore / 25,
      zh: '干货满满',
      en: 'Info Rich',
    },
  ];

  ratios.sort((a, b) => b.ratio - a.ratio);
  const top = ratios[0];
  return isEn ? top.en : top.zh;
}

/**
 * Deterministic offline content value evaluator (0..100 across 4 axes).
 * Used when no API key is present or when `/api/analyze` falls back locally.
 */
export function evaluateLocalContentValue(
  utterances: ReadonlyArray<{ text: string } | string>,
  opts: LocalContentEvalOptions
): ContentEvalResult {
  const texts = utterances
    .map((u) => (typeof u === 'string' ? u : u.text).trim())
    .filter((t) => t.length > 0);

  if (texts.length === 0) {
    return {
      densityScore: 0,
      depthScore: 0,
      originalityScore: 0,
      relevanceScore: 0,
      totalQuality: 0,
      highlightTag: '',
    };
  }

  const recentSlice = texts.slice(-4);
  const combined = recentSlice.join(' ');
  const mode: GameMode = opts.mode ?? 'free';
  const locale = opts.locale;

  const history = new NoveltyHistory();
  const localeCfg = getLocaleConfig(locale);
  let totalUnits = 0;
  let validCount = 0;
  let noveltySum = 0;
  let critCount = 0;
  const uniqueUnits = new Set<string>();

  for (let i = 0; i < recentSlice.length; i++) {
    const density = analyzeUtterance(recentSlice[i], localeCfg, history);
    if (density.isValid) {
      validCount += 1;
      totalUnits += density.contentUnits.length;
      noveltySum += density.noveltyRatio;
      if (density.isCrit) critCount += 1;
      for (const unit of density.contentUnits) {
        uniqueUnits.add(unit);
      }
    }
  }

  if (validCount === 0 || totalUnits === 0) {
    return {
      densityScore: 0,
      depthScore: 0,
      originalityScore: 0,
      relevanceScore: 0,
      totalQuality: 0,
      highlightTag: '',
    };
  }

  const avgNovelty = noveltySum / validCount;
  const lexicalDiversity = Math.min(1, uniqueUnits.size / Math.max(1, totalUnits));

  // 1. Density score (0..25): concrete content units + lexical diversity
  const densityScore = clampInt(
    Math.min(16, totalUnits * 1.15) + lexicalDiversity * 6 + Math.min(3, critCount * 2),
    0,
    25
  );

  // 2. Depth score (0..35): reasoning connectors + structured multi-clause expression
  const connectorHits =
    countMarkerHits(combined, ZH_DEPTH_CONNECTORS) +
    countMarkerHits(combined, EN_DEPTH_CONNECTORS);
  const clauseBreaks = (combined.match(/[，,；;。\.：:—-]/g) ?? []).length;
  const wowHits = recentSlice.reduce((best, t) => {
    const w = evaluateLocalWow(t, locale, { forceDeterministic: true });
    return w.triggered ? Math.max(best, w.score) : best;
  }, 0);

  const depthScore = clampInt(
    Math.min(18, connectorHits * 6) +
      Math.min(8, clauseBreaks * 2.2) +
      (wowHits >= 4 ? 9 : wowHits >= 3 ? 5 : 0) +
      (avgNovelty >= 0.75 ? 4 : avgNovelty * 3),
    0,
    35
  );

  // 3. Originality score (0..20): analogies, humor, storytelling, vivid expressions
  const origHits =
    countMarkerHits(combined, ZH_ORIGINALITY_MARKERS) +
    countMarkerHits(combined, EN_ORIGINALITY_MARKERS);
  const originalityScore = clampInt(
    Math.min(10, origHits * 5) +
      (wowHits >= 5 ? 10 : wowHits >= 4 ? 8 : wowHits >= 3 ? 5 : 0) +
      (lexicalDiversity >= 0.8 ? 4 : Math.round(lexicalDiversity * 3)),
    0,
    20
  );

  // 4. Relevance / Coherence score (0..20)
  let relevanceScore = 0;
  if (mode === 'topic' && opts.topic?.trim()) {
    const topicKeys = extractTopicKeywords(opts.topic, locale);
    let topicHits = 0;
    const lowerCombined = combined.toLowerCase();
    for (const k of topicKeys) {
      if (lowerCombined.includes(k)) topicHits += 1;
    }
    const topicRatio = topicKeys.length > 0 ? Math.min(1, topicHits / Math.min(3, topicKeys.length)) : 0.5;
    relevanceScore = clampInt(
      topicRatio * 12 + Math.min(5, connectorHits * 2.5) + avgNovelty * 3,
      0,
      20
    );
  } else {
    // Endless mode evaluates flow & coherence across utterances
    relevanceScore = clampInt(
      Math.min(8, validCount * 3.2) +
        avgNovelty * 7 +
        Math.min(5, connectorHits * 2),
      0,
      20
    );
  }

  const totalQuality = clampInt(
    densityScore + depthScore + originalityScore + relevanceScore,
    0,
    100
  );

  const highlightTag = pickHighlightTag(
    { densityScore, depthScore, originalityScore, relevanceScore, totalQuality },
    locale,
    mode
  );

  return {
    densityScore,
    depthScore,
    originalityScore,
    relevanceScore,
    totalQuality,
    highlightTag,
  };
}

/**
 * Aggregates full-run utterances into post-run 4-dimension valuation (0..100 each)
 * for `/api/summary` fallback and SummaryView display.
 */
export function evaluateRunContentSummary(
  utterances: ReadonlyArray<{ text: string } | string>,
  opts: LocalContentEvalOptions & {
    wowCount?: number;
    defenseBreaks?: number;
    avgNoveltyRatio?: number;
  }
): {
  contentValuationScore: number;
  dimensions: ContentValuationDimensions;
  bonusReason: string;
} {
  const texts = utterances
    .map((u) => (typeof u === 'string' ? u : u.text).trim())
    .filter((t) => t.length > 0);

  if (texts.length === 0) {
    return {
      contentValuationScore: 20,
      dimensions: { density: 20, depth: 20, coherence: 20, wit: 20 },
      bonusReason:
        opts.locale === 'en-US'
          ? 'Keep speaking full ideas to unlock content bonuses!'
          : '多说出完整观点，即可解锁丰厚内容加分！',
    };
  }

  // Evaluate sliding windows of 3 utterances across the run
  let densityAcc = 0;
  let depthAcc = 0;
  let origAcc = 0;
  let relAcc = 0;
  let windows = 0;

  for (let i = 0; i < texts.length; i += 2) {
    const slice = texts.slice(i, i + 3);
    const ev = evaluateLocalContentValue(slice, opts);
    densityAcc += (ev.densityScore / 25) * 100;
    depthAcc += (ev.depthScore / 35) * 100;
    origAcc += (ev.originalityScore / 20) * 100;
    relAcc += (ev.relevanceScore / 20) * 100;
    windows += 1;
  }

  const wowBoost = Math.min(20, (opts.wowCount ?? 0) * 6);
  const breakBoost = Math.min(15, (opts.defenseBreaks ?? 0) * 4);
  const noveltyBoost = Math.round((opts.avgNoveltyRatio ?? 0.5) * 12);

  const density = clampInt(densityAcc / Math.max(1, windows) + noveltyBoost * 0.5, 15, 100);
  const depth = clampInt(depthAcc / Math.max(1, windows) + breakBoost, 15, 100);
  const coherence = clampInt(relAcc / Math.max(1, windows) + Math.min(10, texts.length), 15, 100);
  const wit = clampInt(origAcc / Math.max(1, windows) + wowBoost, 15, 100);

  const contentValuationScore = clampInt(
    density * 0.25 + depth * 0.35 + coherence * 0.2 + wit * 0.2,
    0,
    100
  );

  const isEn = opts.locale === 'en-US';
  let bonusReason: string;
  if (contentValuationScore >= 80) {
    bonusReason = isEn
      ? 'Dense insight, vivid wit, and commanding flow!'
      : '高密度干货与深度洞察兼备，金句连连！';
  } else if (contentValuationScore >= 60) {
    bonusReason = isEn
      ? 'Solid reasoning and crisp, engaging arguments.'
      : '论证条理清晰，表达饱满有力！';
  } else if (contentValuationScore >= 40) {
    bonusReason = isEn
      ? 'Steady expression—add bold analogies for higher bonus.'
      : '表达流畅稳健，多抛类比与案例可拿更高加分！';
  } else {
    bonusReason = isEn
      ? 'Good warm-up—dive deeper into your ideas next run!'
      : '热身完成，下局多展开因果与细节分数会暴涨！';
  }

  return {
    contentValuationScore,
    dimensions: { density, depth, coherence, wit },
    bonusReason: bonusReason.slice(0, 48),
  };
}
