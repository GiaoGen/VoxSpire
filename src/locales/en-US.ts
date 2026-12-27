import { buildFillerRemover } from '@/combat-math/fillers';
import type { LocaleConfig } from '@/locales/types';

const EN_US_FILLERS: readonly string[] = [
  'you know',
  'i mean',
  'kind of',
  'sort of',
  'basically',
  'literally',
  'actually',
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
  'like',
  'so',
  'well',
  'okay',
  'ok',
  'yeah',
  'yep',
];

const EN_US_STOP_UNITS: ReadonlySet<string> = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'be',
  'to',
  'of',
  'in',
  'on',
  'at',
  'and',
  'or',
  'i',
  'you',
  'he',
  'she',
  'it',
  'we',
  'they',
  'this',
  'that',
]);

const ASCII_WORD_RE = /[a-z0-9]+/g;

function tokenizeEnUs(cleanText: string): string[] {
  const matches = cleanText.toLowerCase().match(ASCII_WORD_RE);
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
