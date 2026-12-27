import { describe, expect, it } from 'vitest';
import {
  TUTORIAL_FOCUS_HOLD_TARGET_SEC,
  TUTORIAL_SHORT_VINE_TARGET,
  TUTORIAL_TOTAL_STEPS,
  TutorialDirector,
} from '@/game/systems/TutorialDirector';

describe('TutorialDirector (L0 Campfire 6-step tutorial)', () => {
  it('starts inactive with null snapshot and zero vine progress', () => {
    const dir = new TutorialDirector();
    expect(dir.isActive()).toBe(false);
    expect(dir.getStep()).toBe(0);
    expect(dir.getShortVineProgress()).toBe(0);
    expect(dir.getSnapshot('zh-CN')).toBeNull();
    expect(dir.getPendingSpawnRequest()).toBeNull();
  });

  it('walks cleanly through all 6 v3 §4.10 steps to completion', () => {
    const dir = new TutorialDirector();
    dir.start();

    // --- Step 1: Kill 3 tutorial parrots ---
    expect(dir.isActive()).toBe(true);
    expect(dir.getStep()).toBe(1);
    expect(dir.getShortVineProgress()).toBe(0);

    const step1Snap = dir.getSnapshot('zh-CN');
    expect(step1Snap).not.toBeNull();
    expect(step1Snap?.step).toBe(1);
    expect(step1Snap?.totalSteps).toBe(TUTORIAL_TOTAL_STEPS);
    expect(step1Snap?.promptZh).toContain('你好');
    expect(step1Snap?.highlightKeyword).toBeNull();
    expect(step1Snap?.progressText).toBe('0/3');

    const req1 = dir.getPendingSpawnRequest();
    expect(req1).toEqual({ kind: 'parrots', count: 3, hpMult: 0.45 });
    expect(dir.getPendingSpawnRequest()).toBeNull();

    // Out-of-order events on Step 1 must not skip ahead
    expect(dir.onFocusHoldTick(2.0).stepAdvanced).toBe(false);
    expect(dir.onDefenseBreak().stepAdvanced).toBe(false);
    expect(dir.onCardCast().shouldStartClimb).toBe(false);

    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: false, newStep: 1 });
    expect(dir.getSnapshot('zh-CN')?.progressText).toBe('1/3');
    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: false, newStep: 1 });
    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: true, newStep: 2 });

    // --- Step 2: Single utterance with >= 5 word bullets ---
    expect(dir.getStep()).toBe(2);
    expect(dir.getSnapshot('zh-CN')?.highlightKeyword).toBeNull();
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.65,
    });

    // Short utterance (3 bullets) does not complete Step 2
    expect(dir.onUtteranceBullets(3)).toEqual({
      stepAdvanced: false,
      newStep: 2,
    });
    expect(dir.getSnapshot('zh-CN')?.progressText).toBe('3/5');

    // Long utterance (>= 5 bullets) advances to Step 3
    expect(dir.onUtteranceBullets(6)).toEqual({
      stepAdvanced: true,
      newStep: 3,
    });

    // --- Step 3: Fill short tutorial vine (24 energy) ---
    expect(dir.getStep()).toBe(3);
    expect(dir.getSnapshot('zh-CN')?.highlightKeyword).toBeNull();
    expect(dir.getShortVineProgress()).toBe(0);
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.65,
    });

    // Mix of utterance energy + parrot kill energy fills the 24-energy short vine
    expect(dir.onUtteranceBullets(5, 10)).toEqual({
      stepAdvanced: false,
      newStep: 3,
    });
    expect(dir.getShortVineProgress()).toBeCloseTo(
      10 / TUTORIAL_SHORT_VINE_TARGET,
      4
    );

    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: false, newStep: 3 }); // +4 => 14
    expect(dir.getSnapshot('zh-CN')?.progressText).toBe('14/24');

    expect(dir.onUtteranceBullets(5, 12)).toEqual({
      stepAdvanced: true,
      newStep: 4,
    });
    expect(dir.getShortVineProgress()).toBe(1);

    // --- Step 4: Hold Space focus slow-mo for cumulative >= 1.0s ---
    expect(dir.getStep()).toBe(4);
    expect(dir.getSnapshot('zh-CN')?.highlightKeyword).toBeNull();
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.85,
    });

    expect(dir.onFocusHoldTick(0.4)).toEqual({
      stepAdvanced: false,
      newStep: 4,
    });
    expect(dir.onFocusHoldTick(0.4)).toEqual({
      stepAdvanced: false,
      newStep: 4,
    });
    expect(dir.getSnapshot('zh-CN')?.progressText).toBe(
      `0.8s/${TUTORIAL_FOCUS_HOLD_TARGET_SEC.toFixed(1)}s`
    );

    expect(dir.onFocusHoldTick(0.25)).toEqual({
      stepAdvanced: true,
      newStep: 5,
    });

    // --- Step 5: Scripted rebuttal squirrel + keyword highlight ONLY on Step 5 ---
    expect(dir.getStep()).toBe(5);
    const step5Zh = dir.getSnapshot('zh-CN');
    const step5En = dir.getSnapshot('en-US');
    expect(step5Zh?.highlightKeyword).toBe('证据');
    expect(step5En?.highlightKeyword).toBe('evidence');
    expect(step5Zh?.promptZh).toContain('证据');

    const squirrelReq = dir.getPendingSpawnRequest();
    expect(squirrelReq?.kind).toBe('rebuttal_squirrel');
    if (squirrelReq?.kind === 'rebuttal_squirrel') {
      expect(squirrelReq.bubbleTextZh).toBe('这只是你的感觉，证据呢？');
      expect(squirrelReq.counterKeywords).toContain('证据');
      expect(squirrelReq.counterKeywords).toContain('evidence');
    }

    expect(dir.onDefenseBreak()).toEqual({ stepAdvanced: true, newStep: 6 });

    // --- Step 6: Grant Logic Meteor card -> cast card 1 -> trigger climb & complete ---
    expect(dir.getStep()).toBe(6);
    expect(dir.getSnapshot('zh-CN')?.highlightKeyword).toBeNull();
    expect(dir.getSnapshot('zh-CN')?.completed).toBe(false);

    const cardReq = dir.getPendingSpawnRequest();
    expect(cardReq?.kind).toBe('grant_meteor_card');
    const targetParrotsReq = dir.getPendingSpawnRequest();
    expect(targetParrotsReq?.kind).toBe('parrots');

    const castRes = dir.onCardCast();
    expect(castRes).toEqual({
      stepAdvanced: true,
      shouldStartClimb: true,
      completed: true,
    });
    expect(dir.isCompleted()).toBe(true);
    expect(dir.getSnapshot('zh-CN')?.completed).toBe(true);
    expect(dir.getSnapshot('en-US')?.progressText).toBe('Climbing!');

    // Casting a second time does not re-trigger climb
    expect(dir.onCardCast().shouldStartClimb).toBe(false);

    // Stop deactivates cleanly
    dir.stop();
    expect(dir.isActive()).toBe(false);
    expect(dir.getSnapshot('zh-CN')).toBeNull();
  });

  it('replenishes training targets when cleared prematurely', () => {
    const dir = new TutorialDirector();
    dir.start();
    // Consume initial spawn request
    dir.getPendingSpawnRequest();

    // Simulate 1 parrot killed and 0 alive -> should replenish 2 remaining
    dir.onParrotKilled();
    dir.replenishTargetsIfNeeded(0, 0);
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.45,
    });

    // Advance to Step 5 and verify squirrel replenishes if missing
    dir.onParrotKilled();
    dir.onParrotKilled(); // -> step 2
    dir.onUtteranceBullets(5); // -> step 3
    dir.onUtteranceBullets(12, 24); // -> step 4
    dir.onFocusHoldTick(1.1); // -> step 5
    while (dir.getPendingSpawnRequest() !== null) {
      // drain queue
    }

    dir.replenishTargetsIfNeeded(0, 0);
    expect(dir.getPendingSpawnRequest()?.kind).toBe('rebuttal_squirrel');
  });
});
