import { stripSenseVoiceTags } from '@/combat-math/fillers';
import type { LocaleCode } from '@/locales/types';

const DOUBLE_CONSONANT_RE = /([bcdfghjklmnpqrstvwxyz])\1$/;
const ES_SIBILANT_RE = /(?:s|x|z|ch|sh|o)$/;
const EN_TOKEN_RE = /[a-z0-9]+/g;
const ZH_FILLER_LEAD_RE =
  /^(?:我觉得|其实|那个|就是|然后|嗯+|啊+|呃+|哈哈+|所以|因为|但是)+/;
const EN_STOP_LEAD_SET = new Set([
  'i',
  'we',
  'you',
  'they',
  'it',
  'the',
  'a',
  'an',
  'so',
  'well',
  'um',
  'uh',
  'like',
  'actually',
  'basically',
  'think',
  'believe',
  'is',
  'are',
  'was',
  'were',
]);

interface StemAnalysis {
  stem: string;
  strippedVerbSuffix: boolean;
}

function analyzeEnglishStem(rawWord: string): StemAnalysis {
  const cleaned = rawWord.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleaned.length < 4) {
    return { stem: cleaned, strippedVerbSuffix: false };
  }

  // -ies -> -y (e.g., stories -> story, tries -> try)
  if (cleaned.length >= 5 && cleaned.endsWith('ies')) {
    return { stem: `${cleaned.slice(0, -3)}y`, strippedVerbSuffix: false };
  }

  // -ied -> -y (e.g., tried -> try, carried -> carry)
  if (cleaned.length >= 5 && cleaned.endsWith('ied')) {
    return { stem: `${cleaned.slice(0, -3)}y`, strippedVerbSuffix: false };
  }

  // -ing (e.g., running -> run, baking -> bak, working -> work)
  if (cleaned.length >= 6 && cleaned.endsWith('ing')) {
    let base = cleaned.slice(0, -3);
    if (base.length >= 4 && DOUBLE_CONSONANT_RE.test(base)) {
      base = base.slice(0, -1);
    }
    return { stem: base, strippedVerbSuffix: true };
  }

  // -ed (e.g., baked -> bak, stopped -> stop, played -> play)
  if (cleaned.length >= 5 && cleaned.endsWith('ed')) {
    let base = cleaned.slice(0, -2);
    if (base.length >= 4 && DOUBLE_CONSONANT_RE.test(base)) {
      base = base.slice(0, -1);
    }
    return { stem: base, strippedVerbSuffix: true };
  }

  // -es (e.g., boxes -> box, watches -> watch, bakes -> bake)
  if (cleaned.length >= 4 && cleaned.endsWith('es')) {
    const beforeEs = cleaned.slice(0, -2);
    if (beforeEs.length >= 2 && ES_SIBILANT_RE.test(beforeEs)) {
      return { stem: beforeEs, strippedVerbSuffix: false };
    }
    // Otherwise drop only trailing 's' (bakes -> bake, makes -> make)
    return { stem: cleaned.slice(0, -1), strippedVerbSuffix: false };
  }

  // -s plural / 3rd-person singular (e.g., cats -> cat, runs -> run), keep -ss/-us/-is
  if (
    cleaned.length >= 4 &&
    cleaned.endsWith('s') &&
    !cleaned.endsWith('ss') &&
    !cleaned.endsWith('us') &&
    !cleaned.endsWith('is')
  ) {
    return { stem: cleaned.slice(0, -1), strippedVerbSuffix: false };
  }

  return { stem: cleaned, strippedVerbSuffix: false };
}

/**
 * Lightweight English stemmer: lowercases, strips punctuation, and removes
 * common inflectional suffixes (`ing`, `ed`, `es`, `s`, `ies`/`ied`) for words
 * of length >= 4.
 */
export function normalizeEnglishStem(word: string): string {
  return analyzeEnglishStem(word).stem;
}

function candidateStems(word: string): string[] {
  const cleaned = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleaned) return [];
  const { stem, strippedVerbSuffix } = analyzeEnglishStem(cleaned);
  const out = new Set<string>([cleaned, stem]);
  // Handle silent-e verb stems: baked -> bak -> also matches bake; baking -> bak -> bake
  if (strippedVerbSuffix && stem.length >= 3 && !stem.endsWith('e')) {
    out.add(`${stem}e`);
  }
  return Array.from(out);
}

/**
 * Matches an utterance against a bubble's `counterKeywords`.
 * - `zh-CN`: case-insensitive substring match (after stripping SenseVoice tags).
 * - `en-US`: stemmed token match (with silent-e verb equivalence) + normalized phrase match.
 */
export function matchesCounterKeywords(
  utteranceText: string,
  keywords: readonly string[],
  locale: LocaleCode
): { matched: boolean; matchedKeyword: string | null } {
  const cleanedUtterance = stripSenseVoiceTags(utteranceText).trim();
  if (!cleanedUtterance || keywords.length === 0) {
    return { matched: false, matchedKeyword: null };
  }

  if (locale === 'zh-CN') {
    const lowerUtterance = cleanedUtterance.toLowerCase();
    for (const rawKw of keywords) {
      const kw = rawKw.trim();
      if (!kw) continue;
      if (lowerUtterance.includes(kw.toLowerCase())) {
        return { matched: true, matchedKeyword: kw };
      }
    }
    return { matched: false, matchedKeyword: null };
  }

  // en-US: tokenize utterance into words and build candidate stem set
  const lowerUtterance = cleanedUtterance.toLowerCase();
  const utteranceWords = lowerUtterance.match(EN_TOKEN_RE) ?? [];
  const utteranceStemSet = new Set<string>();
  const utteranceStemsSeq: string[] = [];

  for (const token of utteranceWords) {
    utteranceStemsSeq.push(normalizeEnglishStem(token));
    for (const cand of candidateStems(token)) {
      utteranceStemSet.add(cand);
    }
  }

  const normalizedPhraseSpace = utteranceWords.join(' ');

  for (const rawKw of keywords) {
    const kw = rawKw.trim();
    if (!kw) continue;
    const kwLower = kw.toLowerCase();
    const kwWords = kwLower.match(EN_TOKEN_RE) ?? [];

    if (kwWords.length === 0) {
      if (lowerUtterance.includes(kwLower)) {
        return { matched: true, matchedKeyword: kw };
      }
      continue;
    }

    if (kwWords.length === 1) {
      const kwCands = candidateStems(kwWords[0]);
      if (kwCands.some((cand) => utteranceStemSet.has(cand))) {
        return { matched: true, matchedKeyword: kw };
      }
      // Substring fallback for compound words >= 4 chars (e.g. 'tofu' inside 'tofulover')
      const kwStem = normalizeEnglishStem(kwWords[0]);
      if (
        kwStem.length >= 4 &&
        utteranceWords.some((w) => w.includes(kwStem))
      ) {
        return { matched: true, matchedKeyword: kw };
      }
    } else {
      // Multi-word phrase: check normalized phrase inclusion or contiguous stemmed match
      const kwPhrase = kwWords.join(' ');
      if (normalizedPhraseSpace.includes(kwPhrase)) {
        return { matched: true, matchedKeyword: kw };
      }
      const kwStems = kwWords.map((w) => normalizeEnglishStem(w));
      for (let i = 0; i <= utteranceStemsSeq.length - kwStems.length; i++) {
        let allMatch = true;
        for (let j = 0; j < kwStems.length; j++) {
          const uWord = utteranceWords[i + j];
          const uCands = candidateStems(uWord);
          const kCands = candidateStems(kwWords[j]);
          if (!kCands.some((c) => uCands.includes(c))) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          return { matched: true, matchedKeyword: kw };
        }
      }
    }
  }

  return { matched: false, matchedKeyword: null };
}

/**
 * Formats a short, playful stuttering mimicry bubble for the Repeat Parrot.
 * Guaranteed compact: <= 16 chars for zh-CN, <= 5 words for en-US.
 */
export function buildParrotStutter(text: string, locale: LocaleCode): string {
  const cleaned = stripSenseVoiceTags(text)
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (locale === 'zh-CN') {
    const compact = cleaned.replace(/\s+/g, '').replace(ZH_FILLER_LEAD_RE, '');
    const source = compact.length >= 2 ? compact : cleaned.replace(/\s+/g, '');
    if (source.length === 0) {
      return '嘎…嘎嘎？';
    }
    if (source.length === 1) {
      return `${source}…${source}${source}？`;
    }
    const core = source.slice(0, Math.min(4, source.length));
    const head = core.slice(0, 1);
    const tail = core.slice(1);
    const candidate = `${core}…${head}…${tail}？`;
    if (candidate.length <= 16) {
      return candidate;
    }
    const shortCore = source.slice(0, 3);
    return `${shortCore}…${shortCore.slice(0, 1)}…${shortCore.slice(1)}？`.slice(
      0,
      16
    );
  }

  // en-US: <= 5 words (e.g. "sweet… s-sweet tofu?")
  const words = cleaned.toLowerCase().match(EN_TOKEN_RE) ?? [];
  if (words.length === 0) {
    return 'squawk… s-squawk?';
  }

  const contentWords = words.filter((w) => !EN_STOP_LEAD_SET.has(w));
  const picked = (contentWords.length > 0 ? contentWords : words).slice(0, 2);
  const first = picked[0];
  const initial = first.slice(0, 1);

  if (picked.length === 1) {
    return `${first}… ${initial}-${first}?`;
  }
  return `${first}… ${initial}-${first} ${picked[1]}?`;
}
