import { pickL } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';
import type {
  UtteranceResult,
  VoiceMode,
  VoiceProvider,
  VoiceProviderEvents,
} from '@/voice/types';

export interface MockSubmitOptions {
  convertedWords?: string[];
  isWow?: boolean;
  wowType?: UtteranceResult['wowType'];
  wowQuote?: string;
  isCharged?: boolean;
  chargeSec?: number;
}

const DEFAULT_WOW_SAMPLES_EN: readonly { quote: string; fullText: string }[] = [
  {
    quote: "Hot dogs have a bun and a filling, so structurally they're basically tacos.",
    fullText:
      "Hot dogs have a bun and a filling, so structurally they're basically tacos in a stadium costume.",
  },
  {
    quote: 'AI is a power tool for imagination, not a replacement for lived experience.',
    fullText:
      'AI is a power tool for imagination, not a replacement for lived human experience and bold taste.',
  },
  {
    quote: 'Remote work returns two hours of commute back into deep creative focus.',
    fullText:
      'Remote work returns two hours of daily commute back into deep creative focus and healthier routines.',
  },
];

type TimerId = ReturnType<typeof setTimeout>;
type IntervalId = ReturnType<typeof setInterval>;

/**
 * Deterministic mock voice provider for Stage 1 combat testing & headless demos.
 * Supports simulated text submission with syllable onset cadence, manual V-key
 * hold-to-speak streaming, Space charge buffering, and one-click Wow demos.
 */
export class MockTextVoiceProvider implements VoiceProvider {
  private locale: LocaleCode = 'en-US';
  private wowSampleIdx = 0;
  private mode: VoiceMode = 'active';
  private running = false;
  private latencyMs = 600;
  private seq = 0;

  private level = 0;
  private speaking = false;
  private manualHeld = false;
  private activeSubmissions = 0;

  private chargeStartMs = 0;
  private chargeQueue: string[] = [];

  private manualHoldInterval: IntervalId | null = null;
  private readonly timers = new Set<TimerId>();

  private readonly listeners: {
    [K in keyof VoiceProviderEvents]: Set<VoiceProviderEvents[K]>;
  } = {
    onset: new Set(),
    speaking: new Set(),
    utterance: new Set(),
    error: new Set(),
  };

  async start(locale: LocaleCode): Promise<void> {
    this.locale = locale;
    this.running = true;
  }

  stop(): void {
    this.running = false;
    this.clearTimers();
    this.stopManualHoldInternal();
    this.activeSubmissions = 0;
    this.chargeQueue = [];
    this.chargeStartMs = 0;
    this.level = 0;
    this.setSpeakingState(false);
  }

  setMode(mode: VoiceMode): void {
    this.mode = mode;
    if (mode === 'charging') {
      this.chargeStartMs = Date.now();
      this.chargeQueue = [];
    } else if (mode === 'paused_focus') {
      this.stopManualHoldInternal();
      if (this.activeSubmissions === 0) {
        this.level = 0;
        this.setSpeakingState(false);
      }
    }
  }

  async flushCharge(): Promise<void> {
    if (!this.running || this.chargeQueue.length === 0) {
      this.chargeQueue = [];
      this.chargeStartMs = 0;
      return;
    }

    const joined = this.chargeQueue.join(this.locale === 'zh-CN' ? '，' : ' ');
    const chargeSec = Math.min(
      12,
      Math.max(0.5, (Date.now() - this.chargeStartMs) / 1000)
    );
    this.chargeQueue = [];
    this.chargeStartMs = 0;

    this.seq += 1;
    const utterance: UtteranceResult = {
      id: `mock-${this.seq}`,
      seq: this.seq,
      text: joined,
      durationMs: Math.round(chargeSec * 1000),
      isCharged: true,
      chargeSec,
      sttLatencyMs: this.latencyMs,
      source: 'mock',
    };
    this.emit('utterance', utterance);
  }

  getLevel(): number {
    return this.level;
  }

  on<K extends keyof VoiceProviderEvents>(
    evt: K,
    cb: VoiceProviderEvents[K]
  ): () => void {
    const set = this.listeners[evt] as Set<VoiceProviderEvents[K]>;
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  setLatencyMs(ms: number): void {
    this.latencyMs = Math.max(0, Math.round(ms));
  }

  /**
   * Simulates holding the microphone open (e.g. holding the `V` key):
   * emits `speaking(true)` and periodic `onset` pulses every ~200ms with level ~0.85.
   */
  setManualHold(holding: boolean): void {
    if (!this.running) return;
    if (holding) {
      if (this.manualHeld || this.mode === 'paused_focus') return;
      this.manualHeld = true;
      this.level = 0.85;
      this.setSpeakingState(true);
      this.emit('onset');

      let pulse = 0;
      this.manualHoldInterval = setInterval(() => {
        if (!this.running || !this.manualHeld) {
          this.stopManualHoldInternal();
          return;
        }
        pulse += 1;
        this.level = pulse % 2 === 0 ? 0.88 : 0.82;
        this.emit('onset');
      }, 200);
    } else {
      if (!this.manualHeld) return;
      this.stopManualHoldInternal();
      if (this.activeSubmissions === 0) {
        this.level = 0;
        this.setSpeakingState(false);
      }
    }
  }

  /**
   * Submits mock spoken text: immediately emits `speaking(true)` and simulated
   * syllable `onset` events across the mock latency window (~4/sec, 2..6 onsets),
   * then emits the finalized `utterance` after `latencyMs`.
   */
  submitText(text: string, opts?: MockSubmitOptions): void {
    if (!this.running) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    if (this.mode === 'charging') {
      this.chargeQueue.push(trimmed);
      this.level = 0.78;
      this.setSpeakingState(true);
      this.emit('onset');
      return;
    }

    this.activeSubmissions += 1;
    this.level = 0.84;
    this.setSpeakingState(true);

    const onsetCount = this.estimateOnsetCount(trimmed);
    const seq = ++this.seq;
    const utterance: UtteranceResult = {
      id: `mock-${seq}`,
      seq,
      text: trimmed,
      durationMs: Math.max(400, trimmed.length * 140),
      isCharged: Boolean(opts?.isCharged),
      chargeSec: opts?.isCharged ? Math.max(0.5, opts.chargeSec ?? 6) : 0,
      sttLatencyMs: this.latencyMs,
      source: 'mock',
      convertedWords: opts?.convertedWords,
      isWow: opts?.isWow,
      wowType: opts?.wowType,
      wowQuote: opts?.wowQuote,
    };

    // Immediate first syllable onset (0ms feedback)
    this.emit('onset');

    if (this.latencyMs <= 0) {
      for (let i = 1; i < onsetCount; i++) {
        this.emit('onset');
      }
      this.finishSubmission(utterance);
      return;
    }

    // Spread remaining onsets across the latency window (~4/sec)
    const stepMs = Math.max(
      75,
      Math.min(250, Math.floor(this.latencyMs / onsetCount))
    );
    for (let i = 1; i < onsetCount; i++) {
      const delay = i * stepMs;
      if (delay >= this.latencyMs) break;
      this.schedule(() => {
        if (!this.running) return;
        this.level = i % 2 === 0 ? 0.86 : 0.78;
        this.emit('onset');
      }, delay);
    }

    this.schedule(() => {
      if (!this.running) return;
      this.finishSubmission(utterance);
    }, this.latencyMs);
  }

  /**
   * Immediately triggers a dramatic Wow ultimate utterance for Stage 1 demoing.
   */
  triggerWowDemo(
    quote?: string,
    wowType: NonNullable<UtteranceResult['wowType']> = 'ANALOGY'
  ): void {
    if (!this.running) return;
    const sampleEn =
      DEFAULT_WOW_SAMPLES_EN[this.wowSampleIdx % DEFAULT_WOW_SAMPLES_EN.length];
    this.wowSampleIdx += 1;
    const cleanQuote =
      quote?.trim() ||
      pickL(this.locale, sampleEn.quote, '甜豆花才是早餐的灵魂！');
    const fullText =
      quote?.trim() ||
      pickL(
        this.locale,
        sampleEn.fullText,
        '我觉得甜豆花才是早餐的灵魂，就像给清晨点亮一盏琥珀灯'
      );

    this.activeSubmissions += 1;
    this.level = 0.95;
    this.setSpeakingState(true);
    this.emit('onset');

    this.seq += 1;
    const utterance: UtteranceResult = {
      id: `mock-${this.seq}`,
      seq: this.seq,
      text: fullText,
      durationMs: 1800,
      isCharged: false,
      chargeSec: 0,
      sttLatencyMs: 0,
      source: 'mock',
      isWow: true,
      wowType,
      wowQuote: cleanQuote,
    };
    this.emit('utterance', utterance);

    this.schedule(() => {
      this.activeSubmissions = Math.max(0, this.activeSubmissions - 1);
      if (this.activeSubmissions === 0 && !this.manualHeld) {
        this.level = 0;
        this.setSpeakingState(false);
      }
    }, 350);
  }

  private finishSubmission(utterance: UtteranceResult): void {
    this.emit('utterance', utterance);
    this.activeSubmissions = Math.max(0, this.activeSubmissions - 1);
    if (this.activeSubmissions === 0 && !this.manualHeld) {
      this.level = 0;
      this.setSpeakingState(false);
    }
  }

  private estimateOnsetCount(text: string): number {
    const cjkChars = text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g)?.length ?? 0;
    const asciiWords = text.match(/[a-z0-9]+/gi)?.length ?? 0;
    const units = cjkChars + asciiWords;
    if (units <= 4) return 2;
    if (units <= 7) return 3;
    if (units <= 10) return 4;
    if (units <= 14) return 5;
    return 6;
  }

  private setSpeakingState(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    this.emit('speaking', next);
  }

  private stopManualHoldInternal(): void {
    this.manualHeld = false;
    if (this.manualHoldInterval !== null) {
      clearInterval(this.manualHoldInterval);
      this.manualHoldInterval = null;
    }
  }

  private schedule(fn: () => void, ms: number): void {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  private clearTimers(): void {
    for (const id of this.timers) {
      clearTimeout(id);
    }
    this.timers.clear();
  }

  private emit<K extends keyof VoiceProviderEvents>(
    evt: K,
    ...args: Parameters<VoiceProviderEvents[K]>
  ): void {
    const set = this.listeners[evt];
    for (const cb of set) {
      (cb as (...a: Parameters<VoiceProviderEvents[K]>) => void)(...args);
    }
  }
}
