import { describe, expect, it } from 'vitest';
import {
  buildParrotStutter,
  matchesCounterKeywords,
  normalizeEnglishStem,
} from '@/combat-math/keywordMatch';

describe('keywordMatch', () => {
  describe('normalizeEnglishStem', () => {
    it('strips punctuation, lowercases, and trims common inflectional suffixes', () => {
      expect(normalizeEnglishStem('Cats!')).toBe('cat');
      expect(normalizeEnglishStem('Running...')).toBe('run');
      expect(normalizeEnglishStem('boxes')).toBe('box');
      expect(normalizeEnglishStem('stories')).toBe('story');
      expect(normalizeEnglishStem('stopped')).toBe('stop');
      expect(normalizeEnglishStem('dog')).toBe('dog');
    });
  });

  describe('matchesCounterKeywords (zh-CN)', () => {
    it('matches Chinese substrings case-insensitively and ignores SenseVoice tags', () => {
      const res = matchesCounterKeywords(
        '<|zh|><|NEUTRAL|>其实甜豆花才是早餐的灵魂，豆香特别纯粹',
        ['证据', '豆香', '辣椒'],
        'zh-CN'
      );
      expect(res).toEqual({ matched: true, matchedKeyword: '豆香' });

      const mixed = matchesCounterKeywords(
        '我觉得 ai 只是人类创作者的工具',
        ['AI', '速度'],
        'zh-CN'
      );
      expect(mixed).toEqual({ matched: true, matchedKeyword: 'AI' });
    });

    it('returns non-match when no keyword is present', () => {
      const res = matchesCounterKeywords(
        '今天森林里的风好舒服呀',
        ['证据', '成本', '逻辑'],
        'zh-CN'
      );
      expect(res).toEqual({ matched: false, matchedKeyword: null });
    });
  });

  describe('matchesCounterKeywords (en-US)', () => {
    it('matches plural and verb inflections via stemming (running->run, cats->cat, baked->bake)', () => {
      expect(
        matchesCounterKeywords(
          'I love running in the forest every morning',
          ['run', 'sleep'],
          'en-US'
        )
      ).toEqual({ matched: true, matchedKeyword: 'run' });

      expect(
        matchesCounterKeywords(
          'Honestly cats are way calmer than dogs',
          ['cat', 'bird'],
          'en-US'
        )
      ).toEqual({ matched: true, matchedKeyword: 'cat' });

      expect(
        matchesCounterKeywords(
          'My grandma baked warm bread at dawn',
          ['bake', 'boil'],
          'en-US'
        )
      ).toEqual({ matched: true, matchedKeyword: 'bake' });
    });

    it('supports reverse direction (keyword inflected, utterance base) and multi-word phrases', () => {
      expect(
        matchesCounterKeywords(
          'Let us bake a sweet pie tonight',
          ['baked'],
          'en-US'
        )
      ).toEqual({ matched: true, matchedKeyword: 'baked' });

      expect(
        matchesCounterKeywords(
          'People working from home save hours daily',
          ['work home', 'from home'],
          'en-US'
        )
      ).toEqual({ matched: true, matchedKeyword: 'from home' });
    });

    it('does not falsely match unrelated words', () => {
      expect(
        matchesCounterKeywords(
          'The sunny sky feels peaceful today',
          ['cat', 'bake', 'run', 'proof'],
          'en-US'
        )
      ).toEqual({ matched: false, matchedKeyword: null });

      expect(
        matchesCounterKeywords(
          'That red car drives fast',
          ['care'],
          'en-US'
        )
      ).toEqual({ matched: false, matchedKeyword: null });
    });
  });

  describe('buildParrotStutter', () => {
    it('builds compact Chinese parrot stutter <= 16 chars', () => {
      const out = buildParrotStutter('我觉得甜豆花才是灵魂', 'zh-CN');
      expect(out.length).toBeLessThanOrEqual(16);
      expect(out).toContain('…');
      expect(out).toContain('甜');
      expect(out.endsWith('？')).toBe(true);

      const empty = buildParrotStutter('   ', 'zh-CN');
      expect(empty.length).toBeLessThanOrEqual(16);
      expect(empty).toBe('嘎…嘎嘎？');
    });

    it('builds compact English parrot stutter <= 5 words', () => {
      const out = buildParrotStutter('I think sweet tofu rules!', 'en-US');
      const wordCount = out.split(/\s+/).filter(Boolean).length;
      expect(wordCount).toBeLessThanOrEqual(5);
      expect(out).toContain('s-sweet');
      expect(out.endsWith('?')).toBe(true);

      const single = buildParrotStutter('coffee', 'en-US');
      expect(single).toBe('coffee… c-coffee?');
    });
  });
});
