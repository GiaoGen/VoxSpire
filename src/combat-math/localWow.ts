import { stripSenseVoiceTags } from '@/combat-math/fillers';
import type { WowType } from '@/game/core/types';
import { getLocaleConfig } from '@/locales';
import type { LocaleCode } from '@/locales/types';

export interface LocalWowResult {
  triggered: boolean;
  wowType: WowType | 'NONE';
  score: number;
  quoteSnippet: string;
  comment: string;
}

const NONE_RESULT: LocalWowResult = {
  triggered: false,
  wowType: 'NONE',
  score: 0,
  quoteSnippet: '',
  comment: '',
};

const ZH_COUNTING_CHARS = new Set([
  '零',
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
  '百',
  '千',
  '万',
  '两',
  '第',
  '个',
]);

const EN_COUNTING_WORDS = new Set([
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'twenty',
  'thirty',
  'hundred',
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
]);

interface SignalRule {
  wowType: WowType;
  patterns: readonly RegExp[];
  requireDetail?: readonly RegExp[];
}

const ZH_SIGNAL_RULES: readonly SignalRule[] = [
  {
    wowType: 'ANALOGY',
    patterns: [
      /就像/,
      /好像/,
      /如同/,
      /好比/,
      /仿佛/,
      /宛如/,
      /犹如/,
      /比作/,
      /简直是/,
      /像[\u4e00-\u9fff]{1,8}一样/,
      /就像[\u4e00-\u9fff]{1,8}/,
    ],
  },
  {
    wowType: 'HUMOR',
    patterns: [
      /离谱/,
      /笑死/,
      /荒谬/,
      /干脆/,
      /除非/,
      /难道/,
      /笑不活/,
      /开玩笑/,
      /不如直接/,
      /怕不是/,
    ],
  },
  {
    wowType: 'STORY',
    patterns: [
      /昨天/,
      /去年/,
      /记得/,
      /有一次/,
      /当时/,
      /清晨/,
      /小时候/,
      /那年/,
      /凌晨/,
      /那次/,
    ],
    requireDetail: [
      /[0-9零一二三四五六七八九十两]+[点分秒岁次块碗杯年天月]/,
      /雨|雪|风|巷|街|店|摊|站|茶|碗|热气|灯|车|海|山|树|奶奶|爷爷|朋友|老板|同事|地铁|机场|厨房|阳台|冬天|夏天|校门|楼下/,
    ],
  },
  {
    wowType: 'INSIGHT',
    patterns: [
      /本质/,
      /核心/,
      /意味/,
      /稀缺/,
      /选择/,
      /定义/,
      /灵魂/,
      /价值/,
      /意义/,
      /代价/,
      /真相/,
      /自由/,
      /边界/,
      /创造力/,
      /尊严/,
    ],
  },
  {
    wowType: 'REBUTTAL',
    patterns: [
      /但是/,
      /然而/,
      /恰恰相反/,
      /其实/,
      /反而/,
      /并非/,
      /并不是/,
      /不是[\u4e00-\u9fff]{1,10}而是/,
      /与其说[\u4e00-\u9fff]{1,10}不如说/,
      /未必/,
      /凭什么/,
      /才不是/,
    ],
  },
];

const EN_SIGNAL_RULES: readonly SignalRule[] = [
  {
    wowType: 'ANALOGY',
    patterns: [
      /\blike an?\b/i,
      /\bas if\b/i,
      /\bmetaphor\b/i,
      /\bjust like\b/i,
      /\breminds me of\b/i,
      /\bis basically an?\b/i,
    ],
  },
  {
    wowType: 'HUMOR',
    patterns: [
      /\bplot twist\b/i,
      /\babsurd\b/i,
      /\bironically\b/i,
      /\bhilarious\b/i,
      /\bmight as well\b/i,
      /\bridiculous\b/i,
      /\bunless\b/i,
    ],
  },
  {
    wowType: 'STORY',
    patterns: [
      /\blast year\b/i,
      /\byesterday\b/i,
      /\bremember when\b/i,
      /\bone time\b/i,
      /\bback in\b/i,
      /\bwhen i was\b/i,
      /\blast winter\b/i,
      /\blast summer\b/i,
    ],
    requireDetail: [
      /\b\d+\b/,
      /\b(?:rain|snow|train|airport|kitchen|street|coffee|grandma|midnight|morning|hours?|miles?|corner|bakery|cat|dog|winter|summer|alley|station|soup|steam)\b/i,
    ],
  },
  {
    wowType: 'INSIGHT',
    patterns: [
      /\bessence\b/i,
      /\bactually about\b/i,
      /\bscarcer\b/i,
      /\bscarce\b/i,
      /\bdefines?\b/i,
      /\bchoice\b/i,
      /\bchoosing\b/i,
      /\bsoul\b/i,
      /\bmeaning\b/i,
      /\bvalue\b/i,
      /\bcreativity\b/i,
      /\bfreedom\b/i,
    ],
  },
  {
    wowType: 'REBUTTAL',
    patterns: [
      /\bbut\b/i,
      /\bhowever\b/i,
      /\bactually\b/i,
      /\bon the contrary\b/i,
      /\binstead\b/i,
      /\bwhereas\b/i,
      /\bnot\b.+\bbut\b/i,
      /\bdoesn['’]?t mean\b/i,
    ],
  },
];

const COMMENTS: Record<LocaleCode, Record<WowType, string>> = {
  'zh-CN': {
    ANALOGY: '这比喻绝了，森林里的小动物都听愣了！',
    REBUTTAL: '一针见血！直接把抬杠松鼠说懵了！',
    HUMOR: '哈哈哈这梗太离谱了，直接笑出暴击！',
    INSIGHT: '直击本质！言灵之树都为你亮起来了！',
    STORY: '画面感拉满！细节直接降维打击！',
  },
  'en-US': {
    ANALOGY: 'What a vivid analogy—the squirrels froze!',
    REBUTTAL: 'Sharp counter! That left them speechless!',
    HUMOR: 'Hilarious twist—pure comedic crit!',
    INSIGHT: 'Deep insight! The tree glows brighter!',
    STORY: 'So vivid—that concrete detail hits hard!',
  },
};

function isRepetitiveOrCounting(
  raw: string,
  tokens: readonly string[],
  locale: LocaleCode
): boolean {
  if (tokens.length === 0) return true;

  // Reject excessive repeated single characters (e.g., 哈哈哈哈, aaaaaa)
  if (/(.)\1{3,}/u.test(raw.replace(/\s+/g, ''))) {
    return true;
  }

  // Unique token ratio check
  const uniqueCount = new Set(tokens).size;
  const uniqueRatio = uniqueCount / tokens.length;
  if (locale === 'zh-CN' && uniqueRatio < 0.62) {
    return true;
  }
  if (locale === 'en-US' && uniqueRatio < 0.64) {
    return true;
  }

  // Reject repeated bigrams (phrase looping like "明天上班明天上班明天上班")
  const bigramCounts = new Map<string, number>();
  for (let i = 0; i < tokens.length - 1; i++) {
    const bg = `${tokens[i]}_${tokens[i + 1]}`;
    const count = (bigramCounts.get(bg) ?? 0) + 1;
    if (count >= 3) return true;
    bigramCounts.set(bg, count);
  }

  // Reject counting sequences
  let numLike = 0;
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      numLike++;
    } else if (locale === 'zh-CN' && ZH_COUNTING_CHARS.has(t)) {
      numLike++;
    } else if (locale === 'en-US' && EN_COUNTING_WORDS.has(t)) {
      numLike++;
    }
  }
  if (numLike / tokens.length >= 0.35) {
    return true;
  }

  return false;
}

function isFlatGroceryList(raw: string): boolean {
  const commaSplits = raw.split(/[、,，]+/).filter((s) => s.trim().length > 0);
  if (commaSplits.length >= 5) {
    const avgLen =
      commaSplits.reduce((acc, part) => acc + part.trim().length, 0) /
      commaSplits.length;
    if (avgLen <= 10) {
      return true;
    }
  }
  return false;
}

function extractExactSnippet(
  originalText: string,
  matchIndex: number,
  locale: LocaleCode
): string {
  const maxLen = 20;
  if (originalText.length <= maxLen) {
    const trimmed = originalText.trim();
    if (trimmed && originalText.includes(trimmed)) {
      return trimmed;
    }
  }

  // Find clause boundaries around matchIndex
  const boundaryRe = /[，。！？；,.!?;]/g;
  let clauseStart = 0;
  let clauseEnd = originalText.length;

  let m: RegExpExecArray | null;
  while ((m = boundaryRe.exec(originalText)) !== null) {
    const idx = m.index;
    if (idx < matchIndex) {
      clauseStart = idx + 1;
    } else {
      clauseEnd = idx;
      break;
    }
  }

  let candidate = originalText.slice(clauseStart, clauseEnd).trim();
  if (candidate.length < 4) {
    candidate = originalText.trim();
  }

  if (candidate.length > maxLen) {
    if (locale === 'en-US') {
      const sliced = candidate.slice(0, maxLen);
      const lastSpace = sliced.lastIndexOf(' ');
      candidate =
        lastSpace >= 8 ? sliced.slice(0, lastSpace).trim() : sliced.trim();
    } else {
      // Try to center around matchIndex within the clause if matchIndex falls past maxLen
      const relIdx = Math.max(0, matchIndex - clauseStart);
      if (relIdx + 6 > maxLen) {
        const start = Math.max(0, Math.min(relIdx - 4, candidate.length - maxLen));
        candidate = candidate.slice(start, start + maxLen).trim();
      } else {
        candidate = candidate.slice(0, maxLen).trim();
      }
    }
  }

  if (candidate && originalText.includes(candidate)) {
    return candidate;
  }

  const fallback = originalText.trim().slice(0, 12);
  return originalText.includes(fallback) ? fallback : originalText.slice(0, 12);
}

/**
 * Deterministic local Wow Point heuristic with strict anti-filler / anti-repeat /
 * anti-list quality gates. Classifies vivid utterances into ANALOGY, HUMOR,
 * STORY, INSIGHT, or REBUTTAL, returning an exact substring `quoteSnippet`.
 */
export function evaluateLocalWow(
  text: string,
  locale: LocaleCode,
  opts?: { isCrit?: boolean; forceDeterministic?: boolean }
): LocalWowResult {
  const stripped = stripSenseVoiceTags(text).trim();
  if (!stripped) return NONE_RESULT;

  const cfg = getLocaleConfig(locale);
  const clean = cfg.removeFillers(stripped);
  if (!clean) return NONE_RESULT;

  const tokens = cfg.tokenize(clean);
  const contentTokens = tokens.filter((t) => !cfg.stopUnits.has(t));
  const uniqueContent = new Set(contentTokens);

  // Strict minimum content gates
  if (locale === 'zh-CN') {
    const zhCharCount = tokens.join('').length;
    if (zhCharCount < 11 || uniqueContent.size < 8) {
      return NONE_RESULT;
    }
  } else {
    if (tokens.length < 8 || uniqueContent.size < 6) {
      return NONE_RESULT;
    }
  }

  if (isRepetitiveOrCounting(stripped, tokens, locale)) {
    return NONE_RESULT;
  }

  if (isFlatGroceryList(stripped)) {
    return NONE_RESULT;
  }

  const rules = locale === 'zh-CN' ? ZH_SIGNAL_RULES : EN_SIGNAL_RULES;
  const matchedTypes: Array<{
    wowType: WowType;
    matchIndex: number;
    hitCount: number;
  }> = [];

  for (const rule of rules) {
    let firstIdx = -1;
    let hits = 0;

    for (const pat of rule.patterns) {
      const m = pat.exec(stripped);
      if (m) {
        hits += 1;
        if (firstIdx === -1 || m.index < firstIdx) {
          firstIdx = m.index;
        }
      }
    }

    if (hits === 0) continue;

    if (rule.requireDetail && rule.requireDetail.length > 0) {
      const hasDetail = rule.requireDetail.some((d) => d.test(stripped));
      if (!hasDetail) continue;
    }

    matchedTypes.push({
      wowType: rule.wowType,
      matchIndex: firstIdx,
      hitCount: hits,
    });
  }

  if (matchedTypes.length === 0) {
    return NONE_RESULT;
  }

  // Primary type follows rule specificity priority: ANALOGY > HUMOR > STORY > INSIGHT > REBUTTAL
  // unless REBUTTAL has explicit contrastive structure ("不是...而是", "恰恰相反", "on the contrary")
  // and no ANALOGY/HUMOR matched.
  let primary = matchedTypes[0];
  if (
    primary.wowType === 'INSIGHT' &&
    matchedTypes.some(
      (m) =>
        m.wowType === 'REBUTTAL' &&
        (/恰恰相反|不是[\u4e00-\u9fff]{1,10}而是|与其说|on the contrary|not\b.+\bbut\b/i.test(
          stripped
        ))
    )
  ) {
    const reb = matchedTypes.find((m) => m.wowType === 'REBUTTAL');
    if (reb) primary = reb;
  }

  // Compute score 3..5
  const isRichLength =
    locale === 'zh-CN' ? tokens.join('').length >= 16 : tokens.length >= 12;
  let score = 3;
  if (isRichLength || opts?.isCrit) {
    score += 1;
  }
  if (
    matchedTypes.length >= 2 ||
    primary.hitCount >= 2 ||
    (isRichLength && opts?.isCrit)
  ) {
    score += 1;
  }
  score = Math.min(5, Math.max(3, score));

  const quoteSnippet = extractExactSnippet(stripped, primary.matchIndex, locale);

  return {
    triggered: true,
    wowType: primary.wowType,
    score,
    quoteSnippet,
    comment: COMMENTS[locale][primary.wowType],
  };
}
