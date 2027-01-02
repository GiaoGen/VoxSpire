import { describe, expect, it, vi } from 'vitest';
import type { DensityResult } from '@/game/core/types';
import {
  AdhdSystem,
  countAdhdWords,
  isSingleRichSentence,
} from '@/game/systems/AdhdSystem';
import {
  ENGLISH_BUBBLE_MAX_LINES,
  ENGLISH_BUBBLE_MAX_WIDTH,
  resolveBubbleGlyphSize,
  resolveBubbleMaxWidth,
  wrapBubbleText,
} from '@/game/systems/BubbleLayer';
import { rollChestLoot } from '@/game/systems/ChestLootSystem';
import { EquipmentSystem } from '@/game/systems/EquipmentSystem';
import { RunDirector } from '@/game/systems/RunDirector';
import { isLegendTierTag, ScoreSystem } from '@/game/systems/ScoreSystem';
import { TutorialDirector } from '@/game/systems/TutorialDirector';
import { MockTextVoiceProvider } from '@/voice/MockTextVoiceProvider';
import { VadRestSttProvider } from '@/voice/VadRestSttProvider';
import type { UtteranceResult, VoiceError } from '@/voice/types';

const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff]/;

function makeEnglishDensity(
  overrides: Partial<DensityResult> = {}
): DensityResult {
  return {
    cleanText: 'hot dogs have a bun and filling so they are basically tacos',
    contentUnits: ['hot', 'dogs', 'bun', 'filling', 'basically', 'tacos'],
    noveltyRatio: 1.0,
    bulletCount: 6,
    bulletDamageMult: 1.0,
    isValid: true,
    isCrit: false,
    ...overrides,
  };
}

describe('P0 Bug #2: AdhdSystem English word-count gating (no 18-char explosion)', () => {
  it('does NOT trigger singleRichSentence for 4-word English phrases like "I love iced coffee", and DOES trigger at 7+ words', () => {
    expect(countAdhdWords('I love iced coffee')).toBe(4);
    expect(isSingleRichSentence('I love iced coffee', 'en-US')).toBe(false);
    // Even with >18 non-space characters, <7 words must NOT prematurely fire in en-US
    expect(
      isSingleRichSentence('Extraordinary architectural philosophy today', 'en-US')
    ).toBe(false);

    const sevenWords = 'I love drinking iced coffee every morning';
    expect(countAdhdWords(sevenWords)).toBe(7);
    expect(isSingleRichSentence(sevenWords, 'en-US')).toBe(true);

    // zh-CN retains >= 18 non-whitespace character threshold
    expect(isSingleRichSentence('我喜欢喝冰美式', 'zh-CN')).toBe(false);
    expect(
      isSingleRichSentence(
        '我每天早上都必须先喝一杯浓郁冰美式咖啡提神醒脑',
        'zh-CN'
      )
    ).toBe(true);
  });

  it('buffers short English utterances instead of calling judge early, and flushes 7+ word sentences after 1.6s', () => {
    const adhd = new AdhdSystem();
    adhd.reset({ locale: 'en-US', seedWord: 'Iced Coffee', seedDomain: 'Food' });
    expect(adhd.getSeedWord()).toBe('Iced Coffee');
    expect(CJK_RE.test(adhd.getStatusLabel('en-US'))).toBe(false);

    const onResult = vi.fn();
    // Temporarily ensure local fallback path runs synchronously without network
    const origFetch = globalThis.fetch;
    // @ts-expect-error testing local fallback branch without fetch
    globalThis.fetch = undefined;
    try {
      adhd.pushUtterance('I love iced coffee');
      // After 2.0s (< 7.5s window timeout), 4-word English utterance must NOT flush early!
      adhd.update(2.0, {
        locale: 'en-US',
        difficultyScoreMult: 1.0,
        onResult,
      });
      expect(onResult).not.toHaveBeenCalled();

      // Reset and test a 7+ word English utterance -> flushes after >= 1.6s!
      adhd.reset({ locale: 'en-US', seedWord: 'Iced Coffee', seedDomain: 'Food' });
      adhd.pushUtterance(
        'Iced coffee melts quickly because ice absorbs heat from warm air'
      );
      adhd.update(1.7, {
        locale: 'en-US',
        difficultyScoreMult: 1.0,
        onResult,
      });
      expect(onResult).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('P0 Bug #3: ScoreSystem English Tier 3 legend tags & zero CJK in en-US', () => {
  it('triggers Tier 3 full-screen starburst for English Clutch Save! and other legendary tags', () => {
    for (const tag of [
      'Clutch Save!',
      'Legendary Wow',
      'Guard Break!',
      'BOSS SLAIN',
      'Golden Analogy',
      'Godlike Streak',
      '5x Streak',
    ]) {
      expect(isLegendTierTag(tag)).toBe(true);
    }

    const score = new ScoreSystem();
    score.setLocale('en-US');

    // Clutch Save! with modest points (<350) MUST still trigger Tier 3!
    score.addBonusScore(180, 'Clutch Save!');
    const burst = score.getSnapshot().lastScoreBurst;
    expect(burst).not.toBeNull();
    expect(burst?.tier).toBe(3);
    expect(burst?.tag).toBe('Clutch Save!');
    expect(CJK_RE.test(burst?.tag ?? '')).toBe(false);
  });

  it('emits strictly native English tags (0 CJK chars) across all ScoreSystem methods in en-US', () => {
    const score = new ScoreSystem();
    score.setLocale('en-US');

    score.recordKill('parrot', { stageMult: 1 });
    expect(CJK_RE.test(score.getSnapshot().lastScoreBurst?.tag ?? '')).toBe(false);

    score.recordKill('scarecrow', { isElite: true, stageMult: 1 });
    expect(CJK_RE.test(score.getSnapshot().lastScoreBurst?.tag ?? '')).toBe(false);

    score.recordKill('owl_king', { isBoss: true, stageMult: 1 });
    expect(score.getSnapshot().lastScoreBurst?.tier).toBe(3);
    expect(CJK_RE.test(score.getSnapshot().lastScoreBurst?.tag ?? '')).toBe(false);

    score.recordDefenseBreak(1);
    expect(score.getSnapshot().lastScoreBurst?.tag).toBe('Guard Break!');
    expect(CJK_RE.test(score.getSnapshot().lastScoreBurst?.tag ?? '')).toBe(false);

    // Trigger Flow Fever (4 crit utterances)
    for (let i = 0; i < 4; i++) {
      score.recordUtteranceDensity(makeEnglishDensity({ isCrit: true }));
      expect(CJK_RE.test(score.getSnapshot().lastScoreBurst?.tag ?? '')).toBe(false);
    }
    expect(score.getSnapshot().lastScoreBurst?.tag).toBe('Flow Fever!');

    const evalRes = score.applyAiContentEval(
      {
        densityScore: 20,
        depthScore: 26,
        originalityScore: 18,
        relevanceScore: 18,
        totalQuality: 82,
        highlightTag: '',
      },
      'topic'
    );
    expect(evalRes.popup?.tag).toBe('Content Bonus');
    expect(CJK_RE.test(evalRes.popup?.tag ?? '')).toBe(false);

    score.addBonusScore(50);
    expect(score.getSnapshot().lastScoreBurst?.tag).toBe('Bonus');
    expect(CJK_RE.test(score.getSnapshot().lastScoreBurst?.tag ?? '')).toBe(false);
  });
});

describe('BubbleLayer English pixel crispness & word-boundary wrapping', () => {
  it('always keeps English glyphSize at 12px and widens max width to 236px', () => {
    const longEn =
      'Your argument sounds clever on paper, but where is your actual evidence?';
    expect(resolveBubbleGlyphSize(longEn, 'rebuttal')).toBe(12);
    expect(resolveBubbleGlyphSize(longEn, 'parrot_repeat')).toBe(12);
    expect(resolveBubbleGlyphSize('Hello!', 'topic_argument')).toBe(12);
    expect(resolveBubbleMaxWidth(longEn)).toBe(ENGLISH_BUBBLE_MAX_WIDTH);
    expect(ENGLISH_BUBBLE_MAX_WIDTH).toBe(236);
    expect(resolveBubbleMaxWidth('证据在哪里？')).toBe(216);
  });

  it('wraps English into up to 3 lines strictly on word boundaries with zero mid-word breaks', () => {
    const sentence =
      'Hot dogs have a warm bun and savory filling so structurally they are basically tacos';
    const lines = wrapBubbleText(sentence);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(ENGLISH_BUBBLE_MAX_LINES);

    const originalWords = new Set(sentence.split(' '));
    for (const line of lines) {
      expect(CJK_RE.test(line)).toBe(false);
      const tokens = line.replace(/…$/, '').split(' ');
      for (const token of tokens) {
        expect(originalWords.has(token)).toBe(true);
      }
    }
  });
});

describe('English-first zero-CJK guarantees across game systems & voice providers', () => {
  it('produces zero CJK in English EquipmentSystem, ChestLootSystem, TutorialDirector, and RunDirector outputs', () => {
    // EquipmentSystem
    const eq = new EquipmentSystem(() => 0.42);
    const bs = eq.openBlacksmith({
      completedWave: 6,
      difficulty: 'standard',
      biomeId: 'thorn_hive',
      runCoins: 500,
      locale: 'en-US',
    });
    for (const offer of bs.offers) {
      expect(CJK_RE.test(offer.item.nameEn)).toBe(false);
      for (const diff of offer.statDiffs) {
        expect(CJK_RE.test(diff.label)).toBe(false);
        expect(CJK_RE.test(diff.deltaText)).toBe(false);
      }
    }

    // ChestLootSystem
    const loot = rollChestLoot({
      heroId: 'acorn_knight',
      currentWeaponId: 'knight_acorn_blade',
      weaponRefine: 0,
      ownedUpgrades: {},
      currentCardCount: 0,
      difficulty: 'standard',
      wave: 3,
    });
    for (const item of loot) {
      expect(item.tagEn.length).toBeGreaterThan(0);
      expect(item.descEn.length).toBeGreaterThan(0);
      expect(CJK_RE.test(item.nameEn)).toBe(false);
      expect(CJK_RE.test(item.tagEn)).toBe(false);
      expect(CJK_RE.test(item.descEn)).toBe(false);
    }

    // TutorialDirector
    const tut = new TutorialDirector();
    tut.start();
    const s1 = tut.getSnapshot('en-US');
    expect(s1).not.toBeNull();
    expect(s1!.promptEn).toContain('Hello!');
    expect(CJK_RE.test(s1!.titleEn)).toBe(false);
    expect(CJK_RE.test(s1!.promptEn)).toBe(false);

    // RunDirector
    const dir = new RunDirector();
    const floorTitle = dir.getLayerTitle(2, 'L2 · Trunk Vine Gallery', 'en-US');
    expect(floorTitle).toBe('Floor 2 · Trunk Vine Gallery');
    expect(CJK_RE.test(floorTitle)).toBe(false);
  });

  it('emits authentic English default quotes in MockTextVoiceProvider and English errors in VadRestSttProvider when en-US', async () => {
    const mock = new MockTextVoiceProvider();
    const received: UtteranceResult[] = [];
    mock.on('utterance', (u) => received.push(u));
    await mock.start('en-US');
    mock.triggerWowDemo();
    mock.stop();

    expect(received).toHaveLength(1);
    expect(CJK_RE.test(received[0].text)).toBe(false);
    expect(CJK_RE.test(received[0].wowQuote ?? '')).toBe(false);
    expect(received[0].text).not.toContain('甜豆花');

    // VadRestSttProvider in Node (no navigator.mediaDevices) emits English MIC_UNSUPPORTED error in en-US
    const stt = new VadRestSttProvider();
    const errors: VoiceError[] = [];
    stt.on('error', (e) => errors.push(e));
    await expect(stt.start('en-US')).rejects.toThrow('MIC_UNSUPPORTED');
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('MIC_UNSUPPORTED');
    expect(CJK_RE.test(errors[0].message)).toBe(false);
  });
});
