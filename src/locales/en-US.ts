import {
  buildFillerRemover,
  normalizeEnglishContractions,
} from '@/combat-math/fillers';
import type { LocaleConfig } from '@/locales/types';

/**
 * Pure verbal hesitation / noise fillers for en-US.
 * Deliberately excludes `like` (preserves analogies "like a ...") and
 * `actually` (preserves argumentative turns "actually...") from text stripping.
 */
const EN_US_FILLERS: readonly string[] = [
  'you know',
  'i mean',
  'kind of',
  'sort of',
  'basically',
  'literally',
  'hahaha',
  'haha',
  'hehe',
  'umm',
  'um',
  'uhh',
  'uh',
  'erm',
  'er',
  'hmm',
  'hm',
  'ah',
  'oh',
  'so',
  'well',
  'okay',
  'ok',
  'yeah',
  'yep',
];

/**
 * ~115 high-frequency English function words, normalized contractions, and
 * apostrophe fragments excluded from content-unit scoring so filler/function
 * words cannot inflate crits.
 */
const EN_US_STOP_UNITS: ReadonlySet<string> = new Set([
  // Articles & basic copulas / auxiliaries
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'am',
  'do',
  'does',
  'did',
  'have',
  'has',
  'had',
  'would',
  'could',
  'should',
  'will',
  'can',
  'may',
  'might',
  'must',
  // Pronouns & determiners
  'i',
  'me',
  'my',
  'mine',
  'you',
  'your',
  'yours',
  'he',
  'him',
  'his',
  'she',
  'her',
  'hers',
  'it',
  'its',
  'we',
  'us',
  'our',
  'ours',
  'they',
  'them',
  'their',
  'theirs',
  'this',
  'that',
  'these',
  'those',
  // Prepositions & conjunctions
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'for',
  'with',
  'from',
  'about',
  'into',
  'over',
  'after',
  'before',
  'and',
  'or',
  'but',
  'not',
  'if',
  'as',
  'because',
  'while',
  'since',
  'though',
  'although',
  'than',
  'then',
  // Wh-words & common adverbs/quantifiers
  'what',
  'when',
  'where',
  'why',
  'how',
  'which',
  'who',
  'whom',
  'whose',
  'there',
  'here',
  'just',
  'very',
  'really',
  'some',
  'more',
  'most',
  'much',
  'many',
  'only',
  'also',
  'even',
  'still',
  'well',
  'like',
  // Normalized contractions
  'dont',
  'doesnt',
  'didnt',
  'cant',
  'wont',
  'isnt',
  'arent',
  'wasnt',
  'werent',
  'couldnt',
  'wouldnt',
  'shouldnt',
  'havent',
  'hasnt',
  'hadnt',
  'im',
  'ive',
  'ill',
  'id',
  'youre',
  'youve',
  'youll',
  'youd',
  'were',
  'weve',
  'well',
  'theyre',
  'theyve',
  'theyll',
  'hes',
  'shes',
  'thats',
  'theres',
  'whats',
  'whos',
  'lets',
  // Contraction fragments (extra safety net)
  't',
  's',
  'm',
  'd',
  'll',
  're',
  've',
]);

const ASCII_WORD_RE = /[a-z0-9]+/g;

function tokenizeEnUs(cleanText: string): string[] {
  const normalized = normalizeEnglishContractions(cleanText.toLowerCase());
  const matches = normalized.match(ASCII_WORD_RE);
  return matches ?? [];
}

function noveltyKeysEnUs(tokens: string[]): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const token of tokens) {
    if (EN_US_STOP_UNITS.has(token) || seen.has(token)) continue;
    seen.add(token);
    keys.push(token);
  }
  return keys;
}

export const EN_US_LOCALE: LocaleConfig = {
  code: 'en-US',
  label: 'English (en-US)',
  fillers: EN_US_FILLERS,
  stopUnits: EN_US_STOP_UNITS,
  unitWeight: 1.2,
  minValidUnits: 1,
  critUnits: 7,
  maxBubbleUnits: 6,
  removeFillers: buildFillerRemover(EN_US_FILLERS),
  tokenize: tokenizeEnUs,
  noveltyKeys: noveltyKeysEnUs,
};
