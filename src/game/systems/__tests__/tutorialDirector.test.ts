import { describe, expect, it } from 'vitest';
import {
  TUTORIAL_FOCUS_HOLD_TARGET_SEC,
  TUTORIAL_STEP3_SCORE_TARGET,
  TUTORIAL_TOTAL_STEPS,
  TutorialDirector,
} from '@/game/systems/TutorialDirector';

describe('TutorialDirector (V1.1 vine-free 6-step tutorial)', () => {
  it('starts inactive with null snapshot and zero Step 3 score', () => {
    const dir = new TutorialDirector();
    expect(dir.isActive()).toBe(false);
    expect(dir.getStep()).toBe(0);
    expect(dir.getStep3Score()).toBe(0);
    expect(dir.getSnapshot('zh-CN')).toBeNull();
    expect(dir.getPendingSpawnRequest()).toBeNull();
  });

  it('walks cleanly through all 6 V1.1 steps to completion', () => {
    const dir = new TutorialDirector();
    dir.start();

    // --- Step 1: Kill 3 tutorial parrots ---
    expect(dir.isActive()).toBe(true);
    expect(dir.getStep()).toBe(1);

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

    expect(dir.onFocusHoldTick(2.0).stepAdvanced).toBe(false);
    expect(dir.onDefenseBreak().stepAdvanced).toBe(false);
    expect(dir.onCardCast().shouldFinishTutorial).toBe(false);

    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: false, newStep: 1 });
    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: false, newStep: 1 });
    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: true, newStep: 2 });

    // --- Step 2: Single utterance with >= 5 word bullets ---
    expect(dir.getStep()).toBe(2);
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.65,
    });
    expect(dir.onUtteranceBullets(3)).toEqual({ stepAdvanced: false, newStep: 2 });
    expect(dir.onUtteranceBullets(6)).toEqual({ stepAdvanced: true, newStep: 3 });

    // --- Step 3: Reach 150 content score ---
    expect(dir.getStep()).toBe(3);
    expect(dir.getStep3Score()).toBe(0);
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.65,
    });

    expect(dir.onUtteranceBullets(5, 70)).toEqual({
      stepAdvanced: false,
      newStep: 3,
    });
    expect(dir.onParrotKilled()).toEqual({ stepAdvanced: false, newStep: 3 }); // +30 => 100
    expect(dir.getSnapshot('zh-CN')?.progressText).toBe(
      `100/${TUTORIAL_STEP3_SCORE_TARGET}`
    );

    expect(dir.onUtteranceBullets(5, 60)).toEqual({
      stepAdvanced: true,
      newStep: 4,
    });
    expect(dir.getStep3Score()).toBe(TUTORIAL_STEP3_SCORE_TARGET);

    // --- Step 4: Hold Space focus charge for >= 1.0s ---
    expect(dir.getStep()).toBe(4);
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.85,
    });

    expect(dir.onFocusHoldTick(0.4)).toEqual({ stepAdvanced: false, newStep: 4 });
    expect(dir.onFocusHoldTick(0.4)).toEqual({ stepAdvanced: false, newStep: 4 });
    expect(dir.getSnapshot('zh-CN')?.progressText).toBe(
      `0.8s/${TUTORIAL_FOCUS_HOLD_TARGET_SEC.toFixed(1)}s`
    );
    expect(dir.onFocusHoldTick(0.25)).toEqual({ stepAdvanced: true, newStep: 5 });

    // --- Step 5: Scripted rebuttal squirrel ---
    expect(dir.getStep()).toBe(5);
    expect(dir.getSnapshot('zh-CN')?.highlightKeyword).toBe('证据');
    expect(dir.getSnapshot('en-US')?.highlightKeyword).toBe('evidence');
    expect(dir.getPendingSpawnRequest()?.kind).toBe('rebuttal_squirrel');
    expect(dir.onDefenseBreak()).toEqual({ stepAdvanced: true, newStep: 6 });

    // --- Step 6: Cast Logic Meteor -> finish tutorial with portrait cut-in ---
    expect(dir.getStep()).toBe(6);
    expect(dir.getPendingSpawnRequest()?.kind).toBe('grant_meteor_card');
    expect(dir.getPendingSpawnRequest()?.kind).toBe('parrots');

    const castRes = dir.onCardCast();
    expect(castRes).toEqual({
      stepAdvanced: true,
      shouldFinishTutorial: true,
      completed: true,
    });
    expect(dir.isCompleted()).toBe(true);
    expect(dir.onCardCast().shouldFinishTutorial).toBe(false);

    dir.stop();
    expect(dir.isActive()).toBe(false);
  });

  it('replenishes training targets when cleared prematurely', () => {
    const dir = new TutorialDirector();
    dir.start();
    dir.getPendingSpawnRequest();

    dir.onParrotKilled();
    dir.replenishTargetsIfNeeded(0, 0);
    expect(dir.getPendingSpawnRequest()).toEqual({
      kind: 'parrots',
      count: 2,
      hpMult: 0.45,
    });
  });
});
