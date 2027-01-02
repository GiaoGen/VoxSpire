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

  it('enforces English word boundaries so rain/brain/start/great/team/catch do not false-match short keywords', () => {
    // "rain", "wait", "daily" must NOT match "ai" (Tech & Math)
    const rainRes = evaluateAdhdFallback({
      seedWord: 'Leaky Umbrella',
      chain: ['Leaky Umbrella'],
      domainsVisited: ['Daily & Work'],
      pendingRejectedTarget: null,
      recentUtterances: [
        'Because daily rain makes everyone wait outside under awnings',
      ],
      locale: 'en-US',
    });
    expect(rainRes.domain).not.toBe('Tech & Math');

    // "start" / "heart" must NOT match "art" (Culture & Media)
    const heartRes = evaluateAdhdFallback({
      seedWord: '5x Snooze Alarm',
      chain: ['5x Snooze Alarm'],
      domainsVisited: ['Daily & Work'],
      pendingRejectedTarget: null,
      recentUtterances: [
        'Because a loud beep makes your heart race right at the start of the morning',
      ],
      locale: 'en-US',
    });
    expect(heartRes.domain).not.toBe('Culture & Media');

    // "great" / "heat" must NOT match "eat" (Food); "team" must NOT match "tea"; "catch" must NOT match "cat"
    const teamRes = evaluateAdhdFallback({
      seedWord: 'Paper Airplane',
      chain: ['Paper Airplane'],
      domainsVisited: ['General'],
      pendingRejectedTarget: null,
      recentUtterances: [
        'Because our team felt great heat trying to catch the glider',
      ],
      locale: 'en-US',
    });
    expect(teamRes.domain).not.toBe('Food');
    expect(teamRes.domain).not.toBe('Biology');

    // Real standalone "AI" DOES match Tech & Math!
    const realAiRes = evaluateAdhdFallback({
      seedWord: 'Rubber Duck',
      chain: ['Rubber Duck'],
      domainsVisited: ['General'],
      pendingRejectedTarget: null,
      recentUtterances: [
        'Speaking of debugging, now programmers talk to AI instead of rubber ducks',
      ],
      locale: 'en-US',
    });
    expect(realAiRes.domain).toBe('Tech & Math');
    expect(realAiRes.newNode).toBe('ai');
  });

  it('preserves full English concept words (no 6-char slicing) and checks English abrupt jumps by wordCount < 5', () => {
    // "evolution" & "dopamine" must NOT be sliced to "evolut" / "dopami"
    const evoRes = evaluateAdhdFallback({
      seedWord: 'Overripe Banana',
      chain: ['Overripe Banana'],
      domainsVisited: ['Food'],
      pendingRejectedTarget: null,
      recentUtterances: [
        'Which reminds me of human evolution and how primates tracked ripe fruit',
      ],
      locale: 'en-US',
    });
    expect(evoRes.verdict).toBe('valid_jump');
    expect(evoRes.newNode).toBe('evolution');

    const dopaRes = evaluateAdhdFallback({
      seedWord: 'Bubble Wrap',
      chain: ['Bubble Wrap'],
      domainsVisited: ['Daily & Work'],
      pendingRejectedTarget: null,
      recentUtterances: [
        'Because popping each bubble triggers a tiny burst of dopamine in our heads',
      ],
      locale: 'en-US',
    });
    expect(dopaRes.verdict).toBe('valid_jump');
    expect(dopaRes.newNode).toBe('dopamine');

    // Abrupt English jump with < 5 words & no bridge -> logic_break even if > 16 chars
    const abruptEn = evaluateAdhdFallback({
      seedWord: 'Iced Americano',
      chain: ['Iced Americano'],
      domainsVisited: ['Food'],
      pendingRejectedTarget: null,
      recentUtterances: ['quantum physics black hole'],
      locale: 'en-US',
    });
    expect(abruptEn.verdict).toBe('logic_break');
    expect(abruptEn.rejectedTarget).toBe('black hole');
  });
});
