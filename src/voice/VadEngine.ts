import { OnsetDetector } from '@/voice/OnsetDetector';
import type { VoiceMode, VoiceState } from '@/voice/types';

export const VAD_SAMPLE_RATE = 16000;
export const VAD_FRAME_SAMPLES = 160;
export const VAD_FRAME_MS = 10;

export const NOISE_FLOOR_INIT = 0.008;
export const NOISE_FLOOR_ALPHA = 0.02;
export const NOISE_FLOOR_MIN = 0.002;
export const NOISE_FLOOR_MAX = 0.12;

export const MIN_OPEN_THRESHOLD = 0.015;
export const OPEN_THRESHOLD_MULT = 2.6;
export const ECHO_GUARD_MULT = 1.8;
export const ECHO_GUARD_FRAMES = 15; // 150ms

export const SPEECH_START_FRAMES = 3; // 30ms
export const PREROLL_ACTIVE_FRAMES = 20; // 200ms
export const PREROLL_PAUSED_FRAMES = 30; // 300ms
export const SILENCE_CUT_FRAMES = 65; // 650ms
export const SILENCE_CUT_MS = SILENCE_CUT_FRAMES * VAD_FRAME_MS; // 650ms
export const MIN_SEGMENT_SAMPLES = 4800; // 300ms @ 16kHz
export const MAX_SEGMENT_FRAMES = 900; // 9000ms (9.0s)
export const MAX_SEGMENT_MS = MAX_SEGMENT_FRAMES * VAD_FRAME_MS; // 9000ms
export const LOW_ENERGY_SEARCH_FRAMES = 30; // 300ms
export const MAX_CHARGE_FRAMES = 1200; // 12s

export interface VadSegment {
  samples: Float32Array;
  durationMs: number;
  isCharged: boolean;
  chargeSec: number;
}

export interface VadFrameResult {
  speaking: boolean;
  onset: boolean;
  segment: VadSegment | null;
  rms: number;
  noiseFloor: number;
  openThreshold: number;
  echoGuardActive: boolean;
  state: VoiceState;
}

export function computeFrameRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

function concatFrames(frames: readonly Float32Array[]): Float32Array {
  let total = 0;
  for (let i = 0; i < frames.length; i += 1) {
    total += frames[i].length;
  }
  const out = new Float32Array(total);
  let offset = 0;
  for (let i = 0; i < frames.length; i += 1) {
    out.set(frames[i], offset);
    offset += frames[i].length;
  }
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Pure TypeScript 10ms-frame (160 samples @ 16kHz) adaptive VAD, segmentation,
 * echo-protection, pre-roll, and Space-focus/charging buffer engine (v3 §7.2).
 */
export class VadEngine {
  private readonly onsetDetector = new OnsetDetector();

  private mode: VoiceMode = 'active';
  private speaking = false;
  private noiseFloor = NOISE_FLOOR_INIT;
  private echoGuardRemainingFrames = 0;

  private preRollMaxFrames = PREROLL_ACTIVE_FRAMES;
  private preRollFrames: Float32Array[] = [];
  private preRollRms: number[] = [];

  private pendingFrames: Float32Array[] = [];
  private pendingRms: number[] = [];

  private activeFrames: Float32Array[] = [];
  private activeFrameRms: number[] = [];
  private silenceFrames = 0;

  private lowEnergySearchActive = false;
  private lowEnergySearchStartIdx = 0;

  private chargeFrames: Float32Array[] = [];
  private chargePreRollFrames: Float32Array[] = [];
  private chargeSilenceFrames = 0;

  setMode(mode: VoiceMode): void {
    const prevMode = this.mode;
    if (prevMode === mode) return;
    this.mode = mode;

    if (mode === 'paused_focus') {
      // Preserve existing pre-roll and expand capacity to 300ms (30 frames).
      this.speaking = false;
      this.pendingFrames = [];
      this.pendingRms = [];
      this.activeFrames = [];
      this.activeFrameRms = [];
      this.silenceFrames = 0;
      this.lowEnergySearchActive = false;
      this.preRollMaxFrames = PREROLL_PAUSED_FRAMES;
      this.trimPreRoll();
      return;
    }

    if (mode === 'charging') {
      // Seed charging pre-roll from whatever recent audio is buffered so speech
      // that started right as Space was held is preserved cleanly.
      if (this.speaking && this.activeFrames.length > 0) {
        this.chargeFrames = this.activeFrames.slice(-MAX_CHARGE_FRAMES);
        this.chargePreRollFrames = [];
      } else {
        const combined = [...this.preRollFrames, ...this.pendingFrames];
        this.chargePreRollFrames = combined.slice(-PREROLL_ACTIVE_FRAMES);
        this.chargeFrames = [];
      }
      this.activeFrames = [];
      this.activeFrameRms = [];
      this.pendingFrames = [];
      this.pendingRms = [];
      this.silenceFrames = 0;
      this.chargeSilenceFrames = 0;
      this.lowEnergySearchActive = false;
      return;
    }

    // Returning to 'active' or 'picking':
    if (prevMode === 'paused_focus') {
      // Keep the 300ms (30-frame) pre-roll buffer intact until consumed by the
      // next speech start so speaking immediately on Space release never clips.
      this.preRollMaxFrames = PREROLL_PAUSED_FRAMES;
      this.trimPreRoll();
    } else if (prevMode === 'charging') {
      this.preRollMaxFrames = PREROLL_ACTIVE_FRAMES;
      this.speaking = false;
      this.silenceFrames = 0;
      this.lowEnergySearchActive = false;
      this.trimPreRoll();
    }
  }

  getMode(): VoiceMode {
    return this.mode;
  }

  getNoiseFloor(): number {
    return this.noiseFloor;
  }

  getOpenThreshold(): number {
    const base = Math.max(
      MIN_OPEN_THRESHOLD,
      this.noiseFloor * OPEN_THRESHOLD_MULT
    );
    return this.echoGuardRemainingFrames > 0 ? base * ECHO_GUARD_MULT : base;
  }

  isEchoGuardActive(): boolean {
    return this.echoGuardRemainingFrames > 0;
  }

  notifyLoudAudio(): void {
    this.echoGuardRemainingFrames = ECHO_GUARD_FRAMES;
  }

  processFrame(samples: Float32Array, rmsInput?: number): VadFrameResult {
    const rms =
      rmsInput !== undefined && Number.isFinite(rmsInput) && rmsInput >= 0
        ? rmsInput
        : computeFrameRms(samples);
    const frameCopy = samples.slice();

    const echoGuardActive = this.echoGuardRemainingFrames > 0;
    const baseThreshold = Math.max(
      MIN_OPEN_THRESHOLD,
      this.noiseFloor * OPEN_THRESHOLD_MULT
    );
    const openThreshold = echoGuardActive
      ? baseThreshold * ECHO_GUARD_MULT
      : baseThreshold;

    let segment: VadSegment | null = null;
    let onset = false;

    if (this.mode === 'paused_focus') {
      // Never start speaking or emit segments/onsets; maintain 300ms pre-roll.
      this.speaking = false;
      this.pushPreRoll(frameCopy, rms);
      if (rms <= openThreshold) {
        this.updateNoiseFloor(rms);
      }
      this.onsetDetector.processFrame(rms, openThreshold, false, VAD_FRAME_MS);
    } else if (this.mode === 'charging') {
      // Continuously accumulate up to 12s (1200 frames).
      const totalBuffered =
        this.chargePreRollFrames.length + this.chargeFrames.length;
      if (totalBuffered < MAX_CHARGE_FRAMES) {
        this.chargeFrames.push(frameCopy);
      }

      if (rms > openThreshold) {
        this.speaking = true;
        this.chargeSilenceFrames = 0;
      } else {
        if (!this.speaking) {
          this.updateNoiseFloor(rms);
        } else {
          this.chargeSilenceFrames += 1;
          if (this.chargeSilenceFrames >= SILENCE_CUT_FRAMES) {
            this.speaking = false;
          }
        }
      }

      onset = this.onsetDetector.processFrame(
        rms,
        openThreshold,
        this.speaking,
        VAD_FRAME_MS
      );
    } else {
      // 'active' or 'picking' mode
      const above = rms > openThreshold;

      if (!this.speaking) {
        if (above) {
          this.pendingFrames.push(frameCopy);
          this.pendingRms.push(rms);

          if (this.pendingFrames.length >= SPEECH_START_FRAMES) {
            // Transition to speaking and prepend the pre-roll buffer.
            this.speaking = true;
            this.activeFrames = [...this.preRollFrames, ...this.pendingFrames];
            this.activeFrameRms = [...this.preRollRms, ...this.pendingRms];
            this.preRollFrames = [];
            this.preRollRms = [];
            this.pendingFrames = [];
            this.pendingRms = [];
            this.silenceFrames = 0;
            this.lowEnergySearchActive = false;
            this.lowEnergySearchStartIdx = 0;
            // After consuming any preserved 300ms paused_focus pre-roll, return to 200ms.
            this.preRollMaxFrames = PREROLL_ACTIVE_FRAMES;
          } else {
            this.updateNoiseFloor(rms);
          }
        } else {
          // False 1-2 frame blip returns to pre-roll.
          if (this.pendingFrames.length > 0) {
            for (let i = 0; i < this.pendingFrames.length; i += 1) {
              this.pushPreRoll(this.pendingFrames[i], this.pendingRms[i]);
            }
            this.pendingFrames = [];
            this.pendingRms = [];
          }
          this.pushPreRoll(frameCopy, rms);
          this.updateNoiseFloor(rms);
        }
      } else {
        // Currently speaking
        this.activeFrames.push(frameCopy);
        this.activeFrameRms.push(rms);

        if (above) {
          this.silenceFrames = 0;
        } else {
          this.silenceFrames += 1;
        }

        if (this.silenceFrames >= SILENCE_CUT_FRAMES) {
          segment = this.finalizeSilenceCut();
        } else {
          if (
            !this.lowEnergySearchActive &&
            this.activeFrames.length >= MAX_SEGMENT_FRAMES
          ) {
            this.lowEnergySearchActive = true;
            this.lowEnergySearchStartIdx = this.activeFrames.length - 1;
          }

          if (
            this.lowEnergySearchActive &&
            this.activeFrames.length >=
              this.lowEnergySearchStartIdx + LOW_ENERGY_SEARCH_FRAMES
          ) {
            segment = this.finalizeLowEnergyCut();
          }
        }
      }

      const rawOnset = this.onsetDetector.processFrame(
        rms,
        openThreshold,
        this.speaking,
        VAD_FRAME_MS
      );
      onset = this.mode === 'picking' ? false : rawOnset;
    }

    if (this.echoGuardRemainingFrames > 0) {
      this.echoGuardRemainingFrames -= 1;
    }

    return {
      speaking: this.speaking,
      onset,
      segment,
      rms,
      noiseFloor: this.noiseFloor,
      openThreshold,
      echoGuardActive,
      state: this.resolveVoiceState(),
    };
  }

  /**
   * Flushes the entire accumulated `charging` buffer (prepended with up to
   * 200ms pre-roll if speech started right as charging began).
   */
  flushChargeSegment(): {
    samples: Float32Array;
    durationMs: number;
    chargeSec: number;
  } | null {
    const combined =
      this.chargeFrames.length > 0
        ? [...this.chargePreRollFrames, ...this.chargeFrames].slice(
            0,
            MAX_CHARGE_FRAMES
          )
        : [];

    this.chargeFrames = [];
    this.chargePreRollFrames = [];
    this.chargeSilenceFrames = 0;
    this.speaking = false;

    if (combined.length === 0) {
      return null;
    }

    const samples = concatFrames(combined);
    if (samples.length < MIN_SEGMENT_SAMPLES) {
      return null;
    }

    const durationMs = Math.round((samples.length / VAD_SAMPLE_RATE) * 1000);
    const chargeSec = Math.min(12, durationMs / 1000);

    return {
      samples,
      durationMs,
      chargeSec,
    };
  }

  reset(): void {
    this.onsetDetector.reset();
    this.mode = 'active';
    this.speaking = false;
    this.noiseFloor = NOISE_FLOOR_INIT;
    this.echoGuardRemainingFrames = 0;
    this.preRollMaxFrames = PREROLL_ACTIVE_FRAMES;
    this.preRollFrames = [];
    this.preRollRms = [];
    this.pendingFrames = [];
    this.pendingRms = [];
    this.activeFrames = [];
    this.activeFrameRms = [];
    this.silenceFrames = 0;
    this.lowEnergySearchActive = false;
    this.lowEnergySearchStartIdx = 0;
    this.chargeFrames = [];
    this.chargePreRollFrames = [];
    this.chargeSilenceFrames = 0;
  }

  private finalizeSilenceCut(): VadSegment | null {
    const trailingStart = Math.max(
      0,
      this.activeFrames.length - this.silenceFrames
    );
    const speechFrames = this.activeFrames.slice(0, trailingStart);
    const trailingFrames = this.activeFrames.slice(trailingStart);
    const trailingRms = this.activeFrameRms.slice(trailingStart);

    // Seed pre-roll with the tail of the trailing silence for the next utterance.
    this.preRollFrames = trailingFrames.slice(-this.preRollMaxFrames);
    this.preRollRms = trailingRms.slice(-this.preRollMaxFrames);

    this.activeFrames = [];
    this.activeFrameRms = [];
    this.silenceFrames = 0;
    this.lowEnergySearchActive = false;
    this.lowEnergySearchStartIdx = 0;
    this.speaking = false;

    if (speechFrames.length === 0) {
      return null;
    }

    const samples = concatFrames(speechFrames);
    if (samples.length < MIN_SEGMENT_SAMPLES) {
      return null;
    }

    const durationMs = Math.round((samples.length / VAD_SAMPLE_RATE) * 1000);
    return {
      samples,
      durationMs,
      isCharged: false,
      chargeSec: 0,
    };
  }

  private finalizeLowEnergyCut(): VadSegment | null {
    const searchStart = Math.max(
      0,
      Math.min(this.lowEnergySearchStartIdx, this.activeFrameRms.length - 1)
    );
    let minIdx = searchStart;
    let minRms = this.activeFrameRms[searchStart];

    for (let i = searchStart + 1; i < this.activeFrameRms.length; i += 1) {
      if (this.activeFrameRms[i] < minRms) {
        minRms = this.activeFrameRms[i];
        minIdx = i;
      }
    }

    const cutEnd = minIdx + 1;
    const emitFrames = this.activeFrames.slice(0, cutEnd);
    const remainderFrames = this.activeFrames.slice(cutEnd);
    const remainderRms = this.activeFrameRms.slice(cutEnd);

    this.activeFrames = remainderFrames;
    this.activeFrameRms = remainderRms;
    this.lowEnergySearchActive = false;
    this.lowEnergySearchStartIdx = 0;

    // Recompute trailing silence count on the carried-over remainder frames.
    const threshold = this.getOpenThreshold();
    let tailSilence = 0;
    for (let i = remainderRms.length - 1; i >= 0; i -= 1) {
      if (remainderRms[i] <= threshold) {
        tailSilence += 1;
      } else {
        break;
      }
    }
    this.silenceFrames = tailSilence;

    const samples = concatFrames(emitFrames);
    if (samples.length < MIN_SEGMENT_SAMPLES) {
      return null;
    }

    const durationMs = Math.round((samples.length / VAD_SAMPLE_RATE) * 1000);
    return {
      samples,
      durationMs,
      isCharged: false,
      chargeSec: 0,
    };
  }

  private updateNoiseFloor(rms: number): void {
    // Do not let loud speaker echo during the 150ms echo-guard window pollute ambient noise floor.
    if (this.echoGuardRemainingFrames > 0) return;
    const next =
      this.noiseFloor * (1 - NOISE_FLOOR_ALPHA) + rms * NOISE_FLOOR_ALPHA;
    this.noiseFloor = clamp(next, NOISE_FLOOR_MIN, NOISE_FLOOR_MAX);
  }

  private pushPreRoll(frame: Float32Array, rms: number): void {
    this.preRollFrames.push(frame);
    this.preRollRms.push(rms);
    this.trimPreRoll();
  }

  private trimPreRoll(): void {
    while (this.preRollFrames.length > this.preRollMaxFrames) {
      this.preRollFrames.shift();
      this.preRollRms.shift();
    }
  }

  private resolveVoiceState(): VoiceState {
    if (this.mode === 'paused_focus') return 'paused_focus';
    if (this.mode === 'charging') return 'charging';
    if (this.mode === 'picking') return 'picking';
    return this.speaking ? 'speaking' : 'listening';
  }
}
