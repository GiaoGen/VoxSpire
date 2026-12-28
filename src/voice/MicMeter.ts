import type { VoiceErrorCode } from '@/voice/types';

type AudioGlobal = typeof globalThis & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

export interface MicMeterError extends Error {
  code: VoiceErrorCode;
}

function createMicError(code: VoiceErrorCode, message: string): MicMeterError {
  const err = new Error(message) as MicMeterError;
  err.code = code;
  return err;
}

function classifyMicError(err: unknown): MicMeterError {
  const name =
    err instanceof Error
      ? err.name
      : typeof err === 'object' && err !== null && 'name' in err
        ? String((err as { name: unknown }).name)
        : '';

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError'
  ) {
    return createMicError('MIC_PERMISSION_DENIED', 'Microphone permission denied');
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return createMicError('MIC_NOT_FOUND', 'No microphone device found');
  }

  return createMicError(
    'MIC_UNSUPPORTED',
    'Microphone capture is not supported in this environment'
  );
}

/**
 * Lightweight, SSR-safe microphone permission probe and live RMS level meter.
 * Reusable across Stage 2 setup guides and Stage 5 Lobby mic calibration.
 */
export class MicMeter {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private silentGainNode: GainNode | null = null;
  private buffer: Float32Array<ArrayBuffer> | null = null;
  private running = false;

  async start(): Promise<void> {
    if (this.running) return;

    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      throw createMicError(
        'MIC_UNSUPPORTED',
        'Microphone API unavailable (requires browser with HTTPS or localhost)'
      );
    }

    const audioGlobal = globalThis as AudioGlobal;
    const AudioContextCtor =
      audioGlobal.AudioContext || audioGlobal.webkitAudioContext;
    if (!AudioContextCtor) {
      throw createMicError('MIC_UNSUPPORTED', 'Web Audio API unavailable');
    }

    // Safari requires creating and resuming AudioContext synchronously inside
    // the user gesture handler BEFORE awaiting getUserMedia().
    const audioCtx = new AudioContextCtor();
    if (audioCtx.state !== 'running') {
      void audioCtx.resume().catch(() => {});
    }

    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (firstErr) {
        const errName =
          firstErr instanceof Error ? firstErr.name : '';
        if (
          errName === 'OverconstrainedError' ||
          errName === 'NotReadableError' ||
          errName === 'ConstraintNotSatisfiedError'
        ) {
          // Hackintosh / Safari fallback with plain audio constraints
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw firstErr;
        }
      }
    } catch (err) {
      void audioCtx.close().catch(() => {});
      throw classifyMicError(err);
    }

    try {
      if (audioCtx.state !== 'running') {
        await audioCtx.resume();
      }
      const sourceNode = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;

      // Connect through a zero-gain sink to destination so Safari WebKit always
      // pulls frames through the AnalyserNode graph without playing feedback.
      const silentGainNode = audioCtx.createGain();
      silentGainNode.gain.value = 0;

      sourceNode.connect(analyser);
      analyser.connect(silentGainNode);
      silentGainNode.connect(audioCtx.destination);

      this.stream = stream;
      this.audioCtx = audioCtx;
      this.sourceNode = sourceNode;
      this.analyser = analyser;
      this.silentGainNode = silentGainNode;
      this.buffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      this.running = true;
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      void audioCtx.close().catch(() => {});
      throw err;
    }
  }

  stop(): void {
    this.running = false;

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore teardown errors
      }
      this.sourceNode = null;
    }

    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore teardown errors
      }
      this.analyser = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore teardown errors
      }
      this.silentGainNode = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      void ctx.close().catch(() => {});
    }

    this.buffer = null;
  }

  isRunning(): boolean {
    return this.running;
  }

  /**
   * Returns raw RMS energy in [0, 1], or 0 when stopped / in SSR.
   */
  getRms(): number {
    if (!this.running || !this.analyser || !this.buffer) {
      return 0;
    }

    this.analyser.getFloatTimeDomainData(this.buffer);
    let sumSq = 0;
    for (let i = 0; i < this.buffer.length; i += 1) {
      const s = this.buffer[i];
      sumSq += s * s;
    }
    return Math.sqrt(sumSq / this.buffer.length);
  }

  /**
   * Returns normalized visual mic level in [0, 1], or 0 when stopped / in SSR.
   */
  getLevel(): number {
    return Math.min(1, Math.max(0, this.getRms() * 5));
  }
}
