import { describe, expect, it } from 'vitest';
import { analyzeUtterance, NoveltyHistory } from '@/combat-math/density';
import { stripSenseVoiceTags } from '@/combat-math/fillers';
import {
  clampPointToPolygon,
  L3_CANOPY_LAYER,
  pointInPolygon,
  polygonCenter,
} from '@/config/layers';
import { getLocaleConfig } from '@/locales';

describe('Density Formula v2 — v3 §4.3 baseline cases', () => {
  const zh = getLocaleConfig('zh-CN');
  const en = getLocaleConfig('en-US');

  it('1. pure laughter / English filler spam -> invalid, 0 bullets', () => {
    const zhRes = analyzeUtterance('哈哈哈哈哈哈', zh, new NoveltyHistory());
    expect(zhRes.isValid).toBe(false);
    expect(zhRes.bulletCount).toBe(0);
    expect(zhRes.isCrit).toBe(false);

    const enRes = analyzeUtterance(
      'um um um so like you know',
      en,
      new NoveltyHistory()
    );
    expect(enRes.isValid).toBe(false);
    expect(enRes.bulletCount).toBe(0);
    expect(enRes.isCrit).toBe(false);
  });

  it('2. Chinese filler rambling -> <= 1 bullet', () => {
    const res = analyzeUtterance(
      '嗯嗯嗯那个那个就是就是我觉得吧',
      zh,
      new NoveltyHistory()
    );
    expect(res.bulletCount).toBeLessThanOrEqual(1);
    expect(res.isCrit).toBe(false);
  });

  it('3. short valid utterances ("吃豆花" & "I agree") -> 1-2 bullets', () => {
    const zhRes = analyzeUtterance('吃豆花', zh, new NoveltyHistory());
    expect(zhRes.isValid).toBe(true);
    expect(zhRes.bulletCount).toBeGreaterThanOrEqual(1);
    expect(zhRes.bulletCount).toBeLessThanOrEqual(2);
    expect(zhRes.isCrit).toBe(false);

    const enRes = analyzeUtterance('I agree', en, new NoveltyHistory());
    expect(enRes.isValid).toBe(true);
    expect(enRes.bulletCount).toBeGreaterThanOrEqual(1);
    expect(enRes.bulletCount).toBeLessThanOrEqual(2);
    expect(enRes.isCrit).toBe(false);
  });

  it('4. medium sentences -> 2-4 bullets, not crit', () => {
    const zhRes = analyzeUtterance('今天天气不错', zh, new NoveltyHistory());
    expect(zhRes.isValid).toBe(true);
    expect(zhRes.bulletCount).toBeGreaterThanOrEqual(2);
    expect(zhRes.bulletCount).toBeLessThanOrEqual(4);
    expect(zhRes.isCrit).toBe(false);

    const enRes = analyzeUtterance(
      'the weather is nice today',
      en,
      new NoveltyHistory()
    );
    expect(enRes.isValid).toBe(true);
    expect(enRes.bulletCount).toBeGreaterThanOrEqual(2);
    expect(enRes.bulletCount).toBeLessThanOrEqual(4);
    expect(enRes.isCrit).toBe(false);
  });

  it('5. long rich Chinese sentence -> >= 6 bullets, crit = true', () => {
    const res = analyzeUtterance(
      '我觉得甜豆花才是早餐的灵魂，咸的更像汤',
      zh,
      new NoveltyHistory()
    );
    expect(res.isValid).toBe(true);
    expect(res.bulletCount).toBeGreaterThanOrEqual(6);
    expect(res.isCrit).toBe(true);
    expect(res.noveltyRatio).toBeGreaterThanOrEqual(0.6);
  });

  it('6. long rich English sentence -> >= 6 bullets, crit = true', () => {
    const res = analyzeUtterance(
      'Creativity is about choosing not producing and AI makes choice scarcer',
      en,
      new NoveltyHistory()
    );
    expect(res.isValid).toBe(true);
    expect(res.bulletCount).toBeGreaterThanOrEqual(6);
    expect(res.isCrit).toBe(true);
    expect(res.noveltyRatio).toBeGreaterThanOrEqual(0.6);
  });

  it('7. repeating a long sentence -> <= 50% of first bulletCount, not crit', () => {
    const zhHistory = new NoveltyHistory();
    const zhSentence = '我觉得甜豆花才是早餐的灵魂，咸的更像汤';
    const zhFirst = analyzeUtterance(zhSentence, zh, zhHistory);
    const zhSecond = analyzeUtterance(zhSentence, zh, zhHistory);
    expect(zhSecond.isValid).toBe(true);
    expect(zhSecond.bulletCount).toBeLessThanOrEqual(zhFirst.bulletCount * 0.5);
    expect(zhSecond.isCrit).toBe(false);
    expect(zhSecond.noveltyRatio).toBe(0);

    const enHistory = new NoveltyHistory();
    const enSentence =
      'Creativity is about choosing not producing and AI makes choice scarcer';
    const enFirst = analyzeUtterance(enSentence, en, enHistory);
    const enSecond = analyzeUtterance(enSentence, en, enHistory);
    expect(enSecond.isValid).toBe(true);
    expect(enSecond.bulletCount).toBeLessThanOrEqual(enFirst.bulletCount * 0.5);
    expect(enSecond.isCrit).toBe(false);
    expect(enSecond.noveltyRatio).toBe(0);
  });

  it('8. SenseVoice tags produce identical result to untagged text', () => {
    const sentence = '我觉得甜豆花才是早餐的灵魂，咸的更像汤';
    const tagged = `<|zh|><|NEUTRAL|><|Speech|>${sentence}`;

    expect(stripSenseVoiceTags(tagged)).toBe(sentence);

    const untaggedRes = analyzeUtterance(sentence, zh, new NoveltyHistory());
    const taggedRes = analyzeUtterance(tagged, zh, new NoveltyHistory());
    expect(taggedRes).toEqual(untaggedRes);
  });

  it('supports charged utterances, NoveltyHistory reset, and L3 polygon helpers', () => {
    const history = new NoveltyHistory();
    const normal = analyzeUtterance(
      '我觉得甜豆花才是早餐的灵魂，咸的更像汤',
      zh,
      history
    );
    expect(history.size()).toBeGreaterThan(0);
    history.reset();
    expect(history.size()).toBe(0);

    const charged = analyzeUtterance(
      '我觉得甜豆花才是早餐的灵魂，咸的更像汤',
      zh,
      history,
      { isCharged: true, chargeSec: 4, bulletCapBonus: 2 }
    );
    expect(charged.bulletDamageMult).toBeGreaterThan(normal.bulletDamageMult * 2);

    const center = polygonCenter(L3_CANOPY_LAYER.walkPolygon);
    expect(pointInPolygon(center, L3_CANOPY_LAYER.walkPolygon)).toBe(true);
    expect(pointInPolygon({ x: 10, y: 10 }, L3_CANOPY_LAYER.walkPolygon)).toBe(false);

    const clamped = clampPointToPolygon(
      { x: 320, y: 40 },
      L3_CANOPY_LAYER.walkPolygon,
      10
    );
    expect(pointInPolygon(clamped, L3_CANOPY_LAYER.walkPolygon)).toBe(true);
    expect(clamped.y).toBeCloseTo(134, 1);
  });
});
