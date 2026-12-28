import { describe, expect, it } from 'vitest';
import { ScoreSystem } from '@/game/systems/ScoreSystem';
import type { DensityResult } from '@/game/core/types';

function makeDensity(overrides: Partial<DensityResult> = {}): DensityResult {
  return {
    cleanText: '甜豆花就像清晨的一盏暖灯',
    contentUnits: ['甜', '豆', '花', '清', '晨', '暖', '灯'],
    noveltyRatio: 1.0,
    bulletCount: 7,
    bulletDamageMult: 1.0,
    isValid: true,
    isCrit: false,
    ...overrides,
  };
}

describe('V1.1 ScoreSystem (combat + instant fluency + delayed AI bonus)', () => {
  it('accumulates combat kill, elite, boss, and defense break scores with stage multiplier', () => {
    const score = new ScoreSystem();

    const normal = score.recordKill('parrot', { stageMult: 1.0 });
    expect(normal).toBe(30);

    const elite = score.recordKill('scarecrow', { isElite: true, stageMult: 1.3 });
    expect(elite).toBe(Math.round(200 * 1.3));

    const brk = score.recordDefenseBreak(1.3);
    expect(brk).toBe(Math.round(120 * 1.3));

    const boss = score.recordKill('owl_king', { isBoss: true, stageMult: 1.45 });
    expect(boss).toBe(Math.round(800 * 1.45));

    expect(score.getCombatScore()).toBe(normal + elite + brk + boss);
    expect(score.getTotalScore()).toBe(score.getCombatScore());
  });

  it('awards 0 fluency points for invalid/filler utterances and ramps speech combo multiplier up to 2.0x', () => {
    const score = new ScoreSystem();

    const invalid = score.recordUtteranceDensity(
      makeDensity({ isValid: false, contentUnits: [] })
    );
    expect(invalid).toBe(0);
    expect(score.getSpeechCombo()).toBe(0);

    const first = score.recordUtteranceDensity(makeDensity());
    expect(first).toBeGreaterThan(0);
    expect(score.getSpeechCombo()).toBe(1);
    expect(score.getComboMult()).toBeCloseTo(1.08, 4);

    // Charged + crit utterance earns noticeably more
    const chargedCrit = score.recordUtteranceDensity(
      makeDensity({ isCrit: true }),
      { isCharged: true }
    );
    expect(chargedCrit).toBeGreaterThan(first);

    // Combo resets after 12s silence
    score.update(12.1, 12.1);
    expect(score.getSpeechCombo()).toBe(0);
    expect(score.getComboMult()).toBe(1);
  });

  it('applies delayed AI content valuation bonus, emits golden popup, and auto-expires popup on rawDt', () => {
    const score = new ScoreSystem();

    // Low quality (< 35) yields 0 bonus and no popup
    const low = score.applyAiContentEval(
      {
        densityScore: 5,
        depthScore: 8,
        originalityScore: 4,
        relevanceScore: 5,
        totalQuality: 22,
        highlightTag: '',
      },
      'free'
    );
    expect(low.bonus).toBe(0);
    expect(low.popup).toBeNull();
    expect(score.getSnapshot().recentBonusPopup).toBeNull();

    // High quality (>= 75) in topic mode yields juicy bonus and golden HUD popup
    const high = score.applyAiContentEval(
      {
        densityScore: 20,
        depthScore: 28,
        originalityScore: 15,
        relevanceScore: 17,
        totalQuality: 80,
        highlightTag: '深度洞察',
      },
      'topic'
    );
    expect(high.bonus).toBeGreaterThan(300);
    expect(high.bonus).toBeLessThanOrEqual(450);
    expect(high.popup?.tag).toBe('深度洞察');
    expect(score.getAiContentScore()).toBe(high.bonus);
    expect(score.getSnapshot().recentBonusPopup?.points).toBe(high.bonus);

    // Popup clears after 2.4s rawDt even if effectiveDt is 0 (frozen/slow-mo)
    score.update(0, 2.5);
    expect(score.getSnapshot().recentBonusPopup).toBeNull();
    expect(score.getAvgContentQuality()).toBe(Math.round((22 + 80) / 2));
  });
});
