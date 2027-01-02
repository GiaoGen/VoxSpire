import { describe, expect, it } from 'vitest';
import { resolveAudioUrlCandidates } from '@/game/core/BgmPlayer';
import { OnsetDetector } from '@/voice/OnsetDetector';
import {
  ECHO_GUARD_FRAMES,
  ECHO_GUARD_MULT,
  MAX_CHARGE_FRAMES,
  MAX_SEGMENT_FRAMES,
  MIN_OPEN_THRESHOLD,
  NOISE_FLOOR_MAX,
  NOISE_FLOOR_MIN,
  OPEN_THRESHOLD_MULT,
  PREROLL_ACTIVE_FRAMES,
  PREROLL_PAUSED_FRAMES,
  SILENCE_CUT_FRAMES,
  SPEECH_START_FRAMES,
  VAD_FRAME_SAMPLES,
  VadEngine,
} from '@/voice/VadEngine';
import { encodeWav16kMono, encodeWavBlob } from '@/voice/wavEncoder';

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function makeConstantFrame(value: number, tag?: number): Float32Array {
  const frame = new Float32Array(VAD_FRAME_SAMPLES);
  frame.fill(value);
  if (tag !== undefined) {
    frame[0] = tag;
  }
  return frame;
}

describe('wavEncoder', () => {
  it('writes a valid 16kHz 16-bit mono RIFF/WAVE header and exact PCM byte length', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1.5, -1.5, Number.NaN]);
    const buf = encodeWav16kMono(samples, 16000);
    const view = new DataView(buf);

    expect(buf.byteLength).toBe(44 + samples.length * 2);
    expect(readAscii(view, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(readAscii(view, 8, 4)).toBe('WAVE');
    expect(readAscii(view, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16); // PCM fmt chunk size
    expect(view.getUint16(20, true)).toBe(1); // PCM format
    expect(view.getUint16(22, true)).toBe(1); // Mono
    expect(view.getUint32(24, true)).toBe(16000); // Sample rate
    expect(view.getUint32(28, true)).toBe(32000); // Byte rate (16000 * 1 * 2)
    expect(view.getUint16(32, true)).toBe(2); // Block align
    expect(view.getUint16(34, true)).toBe(16); // Bits per sample
    expect(readAscii(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(samples.length * 2);

    // PCM sample values with clamping & NaN safety
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(Math.round(0.5 * 0x7fff));
    expect(view.getInt16(48, true)).toBe(Math.round(-0.5 * 0x8000));
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
    expect(view.getInt16(54, true)).toBe(0);
  });

  it('wraps encoded PCM bytes in an audio/wav Blob', () => {
    const samples = new Float32Array(160);
    const blob = encodeWavBlob(samples);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 160 * 2);
  });
});

describe('OnsetDetector', () => {
  it('fires on a rising syllable peak above threshold and enforces a 120ms refractory period', () => {
    const detector = new OnsetDetector();
    const threshold = 0.02;

    // Quiet pre-speech frames (speaking=false) build 80ms baseline
    for (let i = 0; i < 6; i += 1) {
      expect(detector.processFrame(0.006, threshold, false, 10)).toBe(false);
    }

    // Rising syllable peak with speaking=true fires immediately
    expect(detector.processFrame(0.09, threshold, true, 10)).toBe(true);

    // Next 11 frames (10ms..110ms) must stay suppressed by 120ms refractory period,
    // even if there is a dip and another strong peak inside the window.
    for (let i = 1; i <= 4; i += 1) {
      expect(detector.processFrame(0.015, threshold, true, 10)).toBe(false);
    }
    for (let i = 5; i <= 8; i += 1) {
      expect(detector.processFrame(0.11, threshold, true, 10)).toBe(false);
    }
    // Dip back down before 120ms so frame 12 is a clean new rising syllable peak
    for (let i = 9; i <= 11; i += 1) {
      expect(detector.processFrame(0.015, threshold, true, 10)).toBe(false);
    }

    // Frame 12 (exactly 120ms after previous onset): rising peak fires again!
    expect(detector.processFrame(0.09, threshold, true, 10)).toBe(true);
  });

  it('never fires when speaking is false or energy stays flat', () => {
    const detector = new OnsetDetector();
    expect(detector.processFrame(0.005, 0.02, false, 10)).toBe(false);
    expect(detector.processFrame(0.15, 0.02, false, 10)).toBe(false);

    // Flat sustained tone after initial peak should not re-trigger
    detector.reset();
    detector.processFrame(0.005, 0.02, false, 10);
    expect(detector.processFrame(0.1, 0.02, true, 10)).toBe(true);

    let extraFires = 0;
    for (let i = 0; i < 30; i += 1) {
      if (detector.processFrame(0.1, 0.02, true, 10)) {
        extraFires += 1;
      }
    }
    expect(extraFires).toBe(0);
  });
});

describe('VadEngine', () => {
  it('adapts noise floor on non-speaking frames, clamps bounds, and freezes during speech', () => {
    const vad = new VadEngine();

    // Very quiet room decays noiseFloor down to NOISE_FLOOR_MIN
    for (let i = 0; i < 300; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.0005), 0.0005);
      expect(res.speaking).toBe(false);
    }
    expect(vad.getNoiseFloor()).toBeGreaterThanOrEqual(NOISE_FLOOR_MIN);
    expect(vad.getNoiseFloor()).toBeLessThan(0.003);
    expect(vad.getOpenThreshold()).toBe(MIN_OPEN_THRESHOLD);

    // Moderate background noise (0.012, below 0.015 threshold) lifts noiseFloor
    for (let i = 0; i < 150; i += 1) {
      vad.processFrame(makeConstantFrame(0.012), 0.012);
    }
    expect(vad.getNoiseFloor()).toBeGreaterThan(0.01);
    expect(vad.getNoiseFloor()).toBeLessThanOrEqual(NOISE_FLOOR_MAX);
    expect(vad.getOpenThreshold()).toBeCloseTo(
      vad.getNoiseFloor() * OPEN_THRESHOLD_MULT,
      6
    );

    // Start speaking (3 frames above threshold) and verify noiseFloor freezes while speaking
    for (let i = 0; i < SPEECH_START_FRAMES; i += 1) {
      vad.processFrame(makeConstantFrame(0.12), 0.12);
    }
    const frozenFloor = vad.getNoiseFloor();
    for (let i = 0; i < 25; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.15), 0.15);
      expect(res.speaking).toBe(true);
      expect(res.noiseFloor).toBe(frozenFloor);
    }
  });

  it('prepends 200ms pre-roll on speech start and emits segment after 650ms silence', () => {
    const vad = new VadEngine();

    // Feed 25 quiet frames tagged with their index so we verify exact 200ms pre-roll (frames 5..24)
    for (let i = 0; i < 25; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.004, i / 1000), 0.004);
      expect(res.speaking).toBe(false);
      expect(res.segment).toBeNull();
    }

    // 20 frames (200ms) of speech; speaking should turn true on frame 3
    for (let i = 0; i < 20; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.1), 0.1);
      expect(res.speaking).toBe(i >= SPEECH_START_FRAMES - 1);
      expect(res.segment).toBeNull();
    }

    // 64 frames of silence should not cut yet
    for (let i = 0; i < SILENCE_CUT_FRAMES - 1; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.004), 0.004);
      expect(res.speaking).toBe(true);
      expect(res.segment).toBeNull();
    }

    // 65th frame of silence triggers segment emission
    const cut = vad.processFrame(makeConstantFrame(0.004), 0.004);
    expect(cut.speaking).toBe(false);
    expect(cut.segment).not.toBeNull();

    // Expected length: 20 frames (200ms pre-roll) + 20 frames (200ms speech) = 40 frames = 400ms
    expect(cut.segment?.durationMs).toBe(
      (PREROLL_ACTIVE_FRAMES + 20) * 10
    );
    expect(cut.segment?.samples.length).toBe(
      (PREROLL_ACTIVE_FRAMES + 20) * VAD_FRAME_SAMPLES
    );
    expect(cut.segment?.isCharged).toBe(false);
    // First sample in emitted segment must come from pre-roll frame #5 (tag 5/1000)
    expect(cut.segment?.samples[0]).toBeCloseTo(5 / 1000, 5);
  });

  it('silently discards segments shorter than 300ms (4800 samples)', () => {
    const vad = new VadEngine();

    // Feed only 5 quiet pre-roll frames + 5 speech frames = 100ms total (< 300ms)
    for (let i = 0; i < 5; i += 1) {
      vad.processFrame(makeConstantFrame(0.004), 0.004);
    }
    for (let i = 0; i < 5; i += 1) {
      vad.processFrame(makeConstantFrame(0.1), 0.1);
    }

    let emitted = null;
    for (let i = 0; i < SILENCE_CUT_FRAMES; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.004), 0.004);
      if (res.segment) emitted = res.segment;
    }

    expect(emitted).toBeNull();
  });

  it('splits continuous speech >= 9000ms at the lowest-RMS frame inside the 300ms search window', () => {
    const vad = new VadEngine();

    // Speak continuously for MAX_SEGMENT_FRAMES (900 frames = 9000ms)
    for (let i = 0; i < MAX_SEGMENT_FRAMES; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.1), 0.1);
      expect(res.segment).toBeNull();
    }

    // Next 30 frames form the low-energy search window; put an unmistakable dip at offset 12
    let cutSegment = null;
    for (let i = 0; i < 30; i += 1) {
      const rms = i === 12 ? 0.025 : 0.1;
      const res = vad.processFrame(makeConstantFrame(rms), rms);
      if (res.segment) {
        cutSegment = res.segment;
      }
    }

    expect(cutSegment).not.toBeNull();
    // Index 899 is the 900th frame (searchStart); 12 frames later is frame 912 => 9130ms
    expect(cutSegment!.durationMs).toBeGreaterThanOrEqual(9000);
    expect(cutSegment!.durationMs).toBeLessThanOrEqual(9300);
    // Exact dip cut: 900 frames before loop + 12th loop frame (0-indexed) => 913 frames = 9130ms
    expect(cutSegment!.durationMs).toBe(9130);
  });

  it('enforces 150ms (15 frames) echo protection raising open threshold by 1.8x', () => {
    const vad = new VadEngine();
    const normalThreshold = vad.getOpenThreshold();

    vad.notifyLoudAudio();
    const boostedThreshold = normalThreshold * ECHO_GUARD_MULT;

    // A spike at 1.4x normal threshold must NOT trigger speech while echo guard is active
    const echoSpikeRms = normalThreshold * 1.4;
    for (let i = 0; i < ECHO_GUARD_FRAMES; i += 1) {
      const res = vad.processFrame(makeConstantFrame(echoSpikeRms), echoSpikeRms);
      expect(res.echoGuardActive).toBe(true);
      expect(res.openThreshold).toBeCloseTo(boostedThreshold, 2);
      expect(res.speaking).toBe(false);
    }

    // Frame 16: echo guard expires automatically and threshold drops back
    const afterGuard = vad.processFrame(makeConstantFrame(0.005), 0.005);
    expect(afterGuard.echoGuardActive).toBe(false);
    expect(afterGuard.openThreshold).toBeLessThan(boostedThreshold);
  });

  it('preserves a 300ms pre-roll buffer in paused_focus without firing onsets or segments', () => {
    const vad = new VadEngine();
    vad.setMode('paused_focus');

    // Feed 40 frames (including loud voice right before releasing Space)
    for (let i = 0; i < 40; i += 1) {
      const rms = i >= 30 ? 0.12 : 0.004;
      const res = vad.processFrame(makeConstantFrame(rms, (i + 1) / 1000), rms);
      expect(res.state).toBe('paused_focus');
      expect(res.speaking).toBe(false);
      expect(res.onset).toBe(false);
      expect(res.segment).toBeNull();
    }

    // Release Space -> switch back to active; 300ms (30 frames, tags 11..40) must remain in pre-roll!
    vad.setMode('active');

    // Speak 10 frames (100ms) right after releasing Space
    for (let i = 0; i < 10; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.12), 0.12);
      expect(res.speaking).toBe(i >= SPEECH_START_FRAMES - 1);
    }

    // End with 650ms silence
    let cutSegment = null;
    for (let i = 0; i < SILENCE_CUT_FRAMES; i += 1) {
      const res = vad.processFrame(makeConstantFrame(0.004), 0.004);
      if (res.segment) cutSegment = res.segment;
    }

    expect(cutSegment).not.toBeNull();
    // 30 frames (300ms paused_focus pre-roll) + 10 frames speech = 40 frames = 400ms
    expect(cutSegment?.durationMs).toBe((PREROLL_PAUSED_FRAMES + 10) * 10);
    // First preserved frame should be frame #11 (tag 11/1000)
    expect(cutSegment?.samples[0]).toBeCloseTo(11 / 1000, 5);
  });

  it('accumulates up to 12s in charging mode and flushes via flushChargeSegment', () => {
    const vad = new VadEngine();

    // Build 200ms pre-roll before holding Space for Breathless Chant
    for (let i = 0; i < 20; i += 1) {
      vad.processFrame(makeConstantFrame(0.004, (i + 1) / 1000), 0.004);
    }

    vad.setMode('charging');

    // Speak with pauses for 1400 frames (14s) — must NOT silence-cut and must cap at 12s (1200 frames)
    for (let i = 0; i < 1400; i += 1) {
      const rms = i % 100 < 60 ? 0.1 : 0.004;
      const res = vad.processFrame(makeConstantFrame(rms), rms);
      expect(res.state).toBe('charging');
      expect(res.segment).toBeNull();
    }

    const flushed = vad.flushChargeSegment();
    expect(flushed).not.toBeNull();
    expect(flushed?.samples.length).toBe(MAX_CHARGE_FRAMES * VAD_FRAME_SAMPLES);
    expect(flushed?.durationMs).toBe(12000);
    expect(flushed?.chargeSec).toBe(12);
    // First sample preserves the 200ms pre-roll from before entering charging
    expect(flushed?.samples[0]).toBeCloseTo(1 / 1000, 5);

    // Subsequent flush with no new audio returns null
    expect(vad.flushChargeSegment()).toBeNull();
  });
});

describe('Safari audio compatibility', () => {
  it('prefers MP3 over OGG when Ogg Vorbis is unsupported (Safari) and falls back cleanly on Chrome', () => {
    expect(resolveAudioUrlCandidates('/audio/bgm_battle.ogg', false)).toEqual([
      '/audio/bgm_battle.mp3',
      '/audio/bgm_battle.ogg',
    ]);
    expect(resolveAudioUrlCandidates('/audio/bgm_lobby.ogg', true)).toEqual([
      '/audio/bgm_lobby.ogg',
      '/audio/bgm_lobby.mp3',
    ]);
    expect(resolveAudioUrlCandidates('/audio/custom.wav', false)).toEqual([
      '/audio/custom.wav',
    ]);
  });
});
