import type { TutorialStepSnapshot } from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';

export const TUTORIAL_TOTAL_STEPS = 6;
export const TUTORIAL_STEP1_PARROT_TARGET = 3;
export const TUTORIAL_STEP2_BULLET_TARGET = 5;
export const TUTORIAL_SHORT_VINE_TARGET = 24;
export const TUTORIAL_FOCUS_HOLD_TARGET_SEC = 1.0;

export const TUTORIAL_REBUTTAL_COUNTER_KEYWORDS: readonly string[] = [
  '证据',
  '事实',
  '证明',
  'evidence',
  'proof',
];

export type TutorialSpawnRequest =
  | {
      kind: 'parrots';
      count: number;
      hpMult: number;
    }
  | {
      kind: 'rebuttal_squirrel';
      bubbleTextZh: string;
      bubbleTextEn: string;
      counterKeywords: string[];
      hpMult: number;
    }
  | {
      kind: 'grant_meteor_card';
      quoteSnippetZh: string;
      quoteSnippetEn: string;
    };

export interface TutorialAdvanceResult {
  stepAdvanced: boolean;
  newStep: number;
}

export interface TutorialCardCastResult {
  stepAdvanced: boolean;
  shouldStartClimb: boolean;
  completed: boolean;
}

interface StepCopy {
  titleZh: string;
  titleEn: string;
  promptZh: string;
  promptEn: string;
}

const STEP_COPY: Readonly<Record<number, StepCopy>> = {
  1: {
    titleZh: '开口即攻击',
    titleEn: 'Speak to Attack',
    promptZh: '随便说点什么，比如：你好！',
    promptEn: 'Say anything to attack, e.g. "Hello there!"',
  },
  2: {
    titleZh: '长句字弹连射',
    titleEn: 'Long Sentence Volley',
    promptZh: '再说一句长一点的话，说说你今天做了什么',
    promptEn: 'Say a longer sentence about what you did today',
  },
  3: {
    titleZh: '藤蔓能量充能',
    titleEn: 'Grow the Vine',
    promptZh: '看，藤蔓在长！你说的内容会变成往上爬的力量',
    promptEn: 'Watch the vine grow! Your words power the climb',
  },
  4: {
    titleZh: '按住空格时缓思考',
    titleEn: 'Space Focus Slow-Mo',
    promptZh: '按住 Space，时间会变慢——这是你的思考时间',
    promptEn: 'Hold Space to slow time — your thinking window',
  },
  5: {
    titleZh: '关键词破防反驳',
    titleEn: 'Counter-Keyword Break',
    promptZh: '这只松鼠在抬杠！反驳它，试试提到『证据』',
    promptEn: 'This squirrel is arguing! Rebut it by mentioning "evidence"',
  },
  6: {
    titleZh: '妙语大招与出发',
    titleEn: 'Ultimate Card & Climb',
    promptZh: '妙语获得大招卡！按 1 释放，然后爬上藤蔓出发吧',
    promptEn: 'Ultimate card earned! Press 1 to cast and climb the vine',
  },
};

/**
 * Pure TypeScript 6-step L0 Campfire tutorial state machine (v3 §4.10).
 * Deterministic and AI-free; works seamlessly with both real microphone and text simulation.
 */
export class TutorialDirector {
  private active = false;
  private step = 0; // 0 when inactive, 1..6 when active
  private completed = false;

  private parrotKills = 0;
  private bestStep2Bullets = 0;
  private shortVineEnergy = 0;
  private focusHoldSec = 0;
  private defenseBroken = false;
  private cardCast = false;

  private readonly pendingSpawnQueue: TutorialSpawnRequest[] = [];

  start(): void {
    this.active = true;
    this.step = 1;
    this.completed = false;
    this.parrotKills = 0;
    this.bestStep2Bullets = 0;
    this.shortVineEnergy = 0;
    this.focusHoldSec = 0;
    this.defenseBroken = false;
    this.cardCast = false;
    this.pendingSpawnQueue.length = 0;

    // Step 1: spawn 3 low-HP tutorial parrots
    this.pendingSpawnQueue.push({
      kind: 'parrots',
      count: TUTORIAL_STEP1_PARROT_TARGET,
      hpMult: 0.45,
    });
  }

  stop(): void {
    this.active = false;
    this.step = 0;
    this.completed = false;
    this.pendingSpawnQueue.length = 0;
  }

  isActive(): boolean {
    return this.active;
  }

  isCompleted(): boolean {
    return this.completed;
  }

  getStep(): number {
    return this.active ? this.step : 0;
  }

  getShortVineProgress(): number {
    if (!this.active) return 0;
    if (this.step < 3) return 0;
    if (this.step > 3) return 1;
    return Math.max(
      0,
      Math.min(1, this.shortVineEnergy / TUTORIAL_SHORT_VINE_TARGET)
    );
  }

  getShortVineEnergy(): number {
    if (!this.active || this.step < 3) return 0;
    if (this.step > 3) return TUTORIAL_SHORT_VINE_TARGET;
    return Math.min(TUTORIAL_SHORT_VINE_TARGET, Math.round(this.shortVineEnergy));
  }

  getPendingSpawnRequest(): TutorialSpawnRequest | null {
    return this.pendingSpawnQueue.shift() ?? null;
  }

  /**
   * Ensures training targets remain available on screen if all parrots or the
   * Step 5 rebuttal squirrel were cleared before completing the active step.
   */
  replenishTargetsIfNeeded(
    aliveParrots: number,
    aliveRebuttalSquirrels: number
  ): void {
    if (!this.active || this.completed || this.pendingSpawnQueue.length > 0) {
      return;
    }

    if (this.step === 1) {
      const remaining = Math.max(0, TUTORIAL_STEP1_PARROT_TARGET - this.parrotKills);
      if (remaining > 0 && aliveParrots < remaining) {
        this.pendingSpawnQueue.push({
          kind: 'parrots',
          count: remaining - aliveParrots,
          hpMult: 0.45,
        });
      }
      return;
    }

    if (this.step === 2 || this.step === 3 || this.step === 4) {
      if (aliveParrots < 2) {
        this.pendingSpawnQueue.push({
          kind: 'parrots',
          count: 2 - aliveParrots,
          hpMult: this.step === 4 ? 0.85 : 0.65,
        });
      }
      return;
    }

    if (this.step === 5 && !this.defenseBroken && aliveRebuttalSquirrels < 1) {
      this.queueRebuttalSquirrel();
    }
  }

  onParrotKilled(): TutorialAdvanceResult {
    if (!this.active || this.completed) {
      return { stepAdvanced: false, newStep: this.getStep() };
    }

    if (this.step === 1) {
      this.parrotKills += 1;
      if (this.parrotKills >= TUTORIAL_STEP1_PARROT_TARGET) {
        this.advanceToStep(2);
        return { stepAdvanced: true, newStep: 2 };
      }
      return { stepAdvanced: false, newStep: 1 };
    }

    if (this.step === 3) {
      return this.addShortVineEnergy(4);
    }

    return { stepAdvanced: false, newStep: this.step };
  }

  addShortVineEnergy(amount: number): TutorialAdvanceResult {
    if (!this.active || this.completed || this.step !== 3) {
      return { stepAdvanced: false, newStep: this.getStep() };
    }
    const safeAmount = Math.max(0, amount);
    if (safeAmount <= 0) {
      return { stepAdvanced: false, newStep: 3 };
    }

    this.shortVineEnergy = Math.min(
      TUTORIAL_SHORT_VINE_TARGET,
      this.shortVineEnergy + safeAmount
    );
    if (this.shortVineEnergy >= TUTORIAL_SHORT_VINE_TARGET) {
      this.advanceToStep(4);
      return { stepAdvanced: true, newStep: 4 };
    }
    return { stepAdvanced: false, newStep: 3 };
  }

  onUtteranceBullets(
    count: number,
    energyGained = 0
  ): TutorialAdvanceResult {
    if (!this.active || this.completed) {
      return { stepAdvanced: false, newStep: this.getStep() };
    }

    const safeCount = Math.max(0, Math.floor(count));

    if (this.step === 2) {
      this.bestStep2Bullets = Math.max(this.bestStep2Bullets, safeCount);
      if (safeCount >= TUTORIAL_STEP2_BULLET_TARGET) {
        this.advanceToStep(3);
        return { stepAdvanced: true, newStep: 3 };
      }
      return { stepAdvanced: false, newStep: 2 };
    }

    if (this.step === 3) {
      const gained =
        energyGained > 0 ? energyGained : Math.max(0, safeCount * 2);
      return this.addShortVineEnergy(gained);
    }

    return { stepAdvanced: false, newStep: this.step };
  }

  onFocusHoldTick(rawDt: number): TutorialAdvanceResult {
    if (!this.active || this.completed || this.step !== 4) {
      return { stepAdvanced: false, newStep: this.getStep() };
    }
    const safeDt = Math.max(0, rawDt);
    this.focusHoldSec += safeDt;
    if (this.focusHoldSec >= TUTORIAL_FOCUS_HOLD_TARGET_SEC) {
      this.focusHoldSec = TUTORIAL_FOCUS_HOLD_TARGET_SEC;
      this.advanceToStep(5);
      return { stepAdvanced: true, newStep: 5 };
    }
    return { stepAdvanced: false, newStep: 4 };
  }

  onDefenseBreak(): TutorialAdvanceResult {
    if (!this.active || this.completed || this.step !== 5) {
      return { stepAdvanced: false, newStep: this.getStep() };
    }
    this.defenseBroken = true;
    this.advanceToStep(6);
    return { stepAdvanced: true, newStep: 6 };
  }

  onCardCast(): TutorialCardCastResult {
    if (!this.active || this.completed || this.step !== 6) {
      return {
        stepAdvanced: false,
        shouldStartClimb: false,
        completed: this.completed,
      };
    }
    this.cardCast = true;
    this.completed = true;
    return {
      stepAdvanced: true,
      shouldStartClimb: true,
      completed: true,
    };
  }

  getSnapshot(locale: LocaleCode): TutorialStepSnapshot | null {
    if (!this.active || this.step < 1 || this.step > TUTORIAL_TOTAL_STEPS) {
      return null;
    }

    const copy = STEP_COPY[this.step] ?? STEP_COPY[1];
    const isEn = locale === 'en-US';

    let progressText = '';
    if (this.step === 1) {
      progressText = `${Math.min(TUTORIAL_STEP1_PARROT_TARGET, this.parrotKills)}/${TUTORIAL_STEP1_PARROT_TARGET}`;
    } else if (this.step === 2) {
      progressText = `${Math.min(TUTORIAL_STEP2_BULLET_TARGET, this.bestStep2Bullets)}/${TUTORIAL_STEP2_BULLET_TARGET}`;
    } else if (this.step === 3) {
      progressText = `${this.getShortVineEnergy()}/${TUTORIAL_SHORT_VINE_TARGET}`;
    } else if (this.step === 4) {
      progressText = `${Math.min(TUTORIAL_FOCUS_HOLD_TARGET_SEC, this.focusHoldSec).toFixed(1)}s/${TUTORIAL_FOCUS_HOLD_TARGET_SEC.toFixed(1)}s`;
    } else if (this.step === 5) {
      progressText = this.defenseBroken ? '1/1' : '0/1';
    } else {
      progressText = this.cardCast
        ? isEn
          ? 'Climbing!'
          : '爬藤出发！'
        : '0/1';
    }

    // Highlight counter keyword ONLY on Step 5 per v3 §4.10
    const highlightKeyword =
      this.step === 5 ? (isEn ? 'evidence' : '证据') : null;

    return {
      step: this.step,
      totalSteps: TUTORIAL_TOTAL_STEPS,
      titleZh: copy.titleZh,
      titleEn: copy.titleEn,
      promptZh: copy.promptZh,
      promptEn: copy.promptEn,
      progressText,
      highlightKeyword,
      completed: this.completed,
    };
  }

  private advanceToStep(nextStep: number): void {
    this.step = nextStep;

    if (nextStep === 2) {
      this.pendingSpawnQueue.push({
        kind: 'parrots',
        count: 2,
        hpMult: 0.65,
      });
    } else if (nextStep === 3) {
      this.shortVineEnergy = 0;
      this.pendingSpawnQueue.push({
        kind: 'parrots',
        count: 2,
        hpMult: 0.65,
      });
    } else if (nextStep === 4) {
      this.focusHoldSec = 0;
      this.pendingSpawnQueue.push({
        kind: 'parrots',
        count: 2,
        hpMult: 0.85,
      });
    } else if (nextStep === 5) {
      this.defenseBroken = false;
      this.queueRebuttalSquirrel();
    } else if (nextStep === 6) {
      this.cardCast = false;
      this.pendingSpawnQueue.push({
        kind: 'grant_meteor_card',
        quoteSnippetZh: '事实胜于雄辩！',
        quoteSnippetEn: 'Facts speak louder!',
      });
      this.pendingSpawnQueue.push({
        kind: 'parrots',
        count: 3,
        hpMult: 0.5,
      });
    }
  }

  private queueRebuttalSquirrel(): void {
    this.pendingSpawnQueue.push({
      kind: 'rebuttal_squirrel',
      bubbleTextZh: '这只是你的感觉，证据呢？',
      bubbleTextEn: 'Just a feeling! Where is the evidence?',
      counterKeywords: [...TUTORIAL_REBUTTAL_COUNTER_KEYWORDS],
      hpMult: 1.0,
    });
  }
}
