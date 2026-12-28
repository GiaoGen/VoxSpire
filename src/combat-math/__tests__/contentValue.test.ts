import { describe, expect, it } from 'vitest';
import {
  evaluateLocalContentValue,
  evaluateRunContentSummary,
} from '@/combat-math/contentValue';
import {
  computeAiContentBonus,
  computeSettlementBonus,
} from '@/config/progression';

describe('V1.1 offline content value evaluator (contentValue.ts)', () => {
  it('scores pure filler / empty utterances below bonus threshold (< 35 -> 0 bonus)', () => {
    const empty = evaluateLocalContentValue([], { locale: 'zh-CN', mode: 'free' });
    expect(empty.totalQuality).toBe(0);
    expect(empty.highlightTag).toBe('');
    expect(computeAiContentBonus(empty.totalQuality, 'free')).toBe(0);

    const fillers = evaluateLocalContentValue(
      ['嗯嗯那个就是我觉得吧哈哈哈哈'],
      { locale: 'zh-CN', mode: 'free' }
    );
    expect(fillers.totalQuality).toBeLessThan(35);
    expect(computeAiContentBonus(fillers.totalQuality, 'free')).toBe(0);
  });

  it('rewards structured causal, insightful, and analogical speech with high quality & bonus', () => {
    const richZh = evaluateLocalContentValue(
      [
        '创造力的本质不是生产而是选择，因为AI让生产变廉价，反而让审美和判断变得更加稀缺。',
        '甜豆花就像冬日清晨的一盏暖灯，其实它不仅暖胃，还承载了大家关于清晨的共同记忆。',
      ],
      {
        locale: 'zh-CN',
        mode: 'topic',
        topic: '甜豆花还是咸豆花？',
      }
    );

    expect(richZh.totalQuality).toBeGreaterThanOrEqual(65);
    expect(richZh.depthScore).toBeGreaterThanOrEqual(15);
    expect(richZh.highlightTag.length).toBeGreaterThan(0);

    const topicBonus = computeAiContentBonus(richZh.totalQuality, 'topic');
    expect(topicBonus).toBeGreaterThanOrEqual(300);
    expect(topicBonus).toBeLessThanOrEqual(450);

    // At mid-high quality (65), Topic mode 1.25x weight strictly exceeds Endless mode
    expect(computeAiContentBonus(65, 'topic')).toBeGreaterThan(
      computeAiContentBonus(65, 'free')
    );
  });

  it('evaluates English structured arguments and returns localized English tags', () => {
    const richEn = evaluateLocalContentValue(
      [
        'Remote work is like a quiet cabin because deep focus thrives without two hours of commuting; however, teams still need clear async rituals.',
      ],
      {
        locale: 'en-US',
        mode: 'topic',
        topic: 'Remote Work vs Office',
      }
    );

    expect(richEn.totalQuality).toBeGreaterThanOrEqual(55);
    expect(richEn.highlightTag).toMatch(/^[A-Za-z\s]+$/);
    expect(computeAiContentBonus(richEn.totalQuality, 'topic')).toBeGreaterThan(100);
  });

  it('computes 4-dimension run summary valuation and scales settlement bonus by valid utterance count', () => {
    const summary = evaluateRunContentSummary(
      [
        '首先因为通勤消耗了大量精力，所以居家办公提升了专注度。',
        '但是完全不见面也会削弱信任，就像只靠文字聊天很难建立默契。',
        '因此混合办公其实是兼顾效率与温度的最优解。',
      ],
      {
        locale: 'zh-CN',
        mode: 'topic',
        topic: '远程办公还是坐班',
        wowCount: 2,
        defenseBreaks: 2,
        avgNoveltyRatio: 0.85,
      }
    );

    expect(summary.contentValuationScore).toBeGreaterThanOrEqual(50);
    expect(summary.dimensions.density).toBeGreaterThanOrEqual(15);
    expect(summary.dimensions.depth).toBeGreaterThanOrEqual(15);
    expect(summary.dimensions.coherence).toBeGreaterThanOrEqual(15);
    expect(summary.dimensions.wit).toBeGreaterThanOrEqual(15);
    expect(summary.bonusReason.length).toBeGreaterThan(0);

    // Short run farming guard: 2 valid utterances gets 2/6 = 33% of full settlement bonus
    const shortRunBonus = computeSettlementBonus({
      grade: 'A',
      contentValuationScore: 80,
      validUtteranceCount: 2,
    });
    const fullRunBonus = computeSettlementBonus({
      grade: 'A',
      contentValuationScore: 80,
      validUtteranceCount: 6,
    });
    expect(fullRunBonus).toBe(550 + 80 * 6);
    expect(shortRunBonus).toBe(Math.round(fullRunBonus * (2 / 6)));
  });
});
