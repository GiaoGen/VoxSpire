import { describe, expect, it } from 'vitest';
import {
  computeAdhdJumpScore,
  computeOrbitDecayMult,
  evaluateAdhdFallback,
} from '@/combat-math/adhdScoring';
import { ADHD_SEED_WORDS, pickRandomAdhdSeed } from '@/config/adhdSeeds';

describe('ADHD Mind-Drift Seed Bank & Scoring Math', () => {
  it('picks a random seed word distinct from excluded id', () => {
    expect(ADHD_SEED_WORDS.length).toBeGreaterThanOrEqual(30);
    const first = ADHD_SEED_WORDS[0];
    for (let i = 0; i < 20; i++) {
      const next = pickRandomAdhdSeed(first.id);
      expect(next.id).not.toBe(first.id);
    }
  });

  it('rewards farther semantic drift, new domains, streak, and epic comebacks', () => {
    const close = computeAdhdJumpScore({
      driftFromSeed: 15,
      logicScore: 75,
      streak: 1,
      isNewDomain: false,
      isComeback: false,
    });
    const farNewDomain = computeAdhdJumpScore({
      driftFromSeed: 88,
      logicScore: 90,
      streak: 3,
      isNewDomain: true,
      isComeback: false,
    });
    const comeback = computeAdhdJumpScore({
      driftFromSeed: 75,
      logicScore: 86,
      streak: 1,
      isNewDomain: true,
      isComeback: true,
    });

    expect(farNewDomain.points).toBeGreaterThan(close.points * 3);
    expect(comeback.comebackMult).toBe(2.0);
    expect(comeback.points).toBeGreaterThan(close.points * 4);
    expect(computeOrbitDecayMult(0)).toBe(1);
    expect(computeOrbitDecayMult(3)).toBeLessThan(0.25);
  });

  it('rejects abrupt unbridged jumps as logic_break and rewards bridged jumps / comebacks', () => {
    // 1. Abrupt unbridged jump from food to cosmos -> logic_break!
    const breakRes = evaluateAdhdFallback({
      seedWord: '冰美式',
      chain: ['冰美式'],
      domainsVisited: ['饮食'],
      pendingRejectedTarget: null,
      recentUtterances: ['黑洞火星宇宙'],
      locale: 'zh-CN',
    });
    expect(breakRes.verdict).toBe('logic_break');
    expect(breakRes.rejectedTarget).toBeTruthy();

    // 2. Cleverly bridging the rejected target -> comeback!
    const comebackRes = evaluateAdhdFallback({
      seedWord: '冰美式',
      chain: ['冰美式'],
      domainsVisited: ['饮食'],
      pendingRejectedTarget: breakRes.rejectedTarget ?? '黑洞',
      recentUtterances: [
        '因为黑咖啡颜色深得就像黑洞一样吸光所有困意，顺着引力想到宇宙里的黑洞！',
      ],
      locale: 'zh-CN',
    });
    expect(comebackRes.verdict).toBe('comeback');
    expect(comebackRes.driftFromSeed).toBeGreaterThan(40);

    // 3. Natural bridged jump into a new domain -> valid_jump!
    const validRes = evaluateAdhdFallback({
      seedWord: '冰美式',
      chain: ['冰美式'],
      domainsVisited: ['饮食'],
      pendingRejectedTarget: null,
      recentUtterances: ['喝完冰美式特别提神，所以我经常靠它熬夜加班写代码'],
      locale: 'zh-CN',
    });
    expect(validRes.verdict).toBe('valid_jump');
    expect(validRes.newNode).toBeTruthy();
  });
});
