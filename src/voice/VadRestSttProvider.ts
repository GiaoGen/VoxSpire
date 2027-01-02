import { stripSenseVoiceTags } from '@/combat-math/fillers';
import { pickL } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';
import {
  NOISE_FLOOR_INIT,
  MIN_OPEN_THRESHOLD,
  OPEN_THRESHOLD_MULT,
  VAD_FRAME_SAMPLES,
  VAD_SAMPLE_RATE,
  VadEngine,
  type VadSegment,
} from '@/voice/VadEngine';
import { encodeWavBlob } from '@/voice/wavEncoder';
import type {
  ByokConfig,
  UtteranceResult,
  VadDiagnostics,
  VoiceError,
  VoiceErrorCode,
  VoiceMode,
  VoiceProvider,
  VoiceProviderEvents,
  VoiceState,
} from '@/voice/types';

export interface VadRestSttProviderOptions {
  byok?: Partial<ByokConfig>;
  sttUrl?: string;
}

interface SttApiResponse {
  ok?: boolean;
  text?: string;
  provider?: string;
  latencyMs?: number;
  durationSecEstimate?: number;
  error?: string;
  code?: string;
  message?: string;
  fallbackRecommended?: boolean;
  retryAfterSec?: number;
}

interface WorkletFrameMessage {
  samples?: Float32Array;
  rms?: number;
}

interface BrowserSpeechRecognitionAlternative {
  transcript?: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal?: boolean;
  0?: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex?: number;
  results?: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

type AudioGlobal = typeof globalThis & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  SpeechRecognition?: BrowserSpeechRecognitionCtor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
};

const WORKLET_URL = '/worklets/vad-processor.js';
const WORKLET_PROCESSOR_NAME = 'vad-processor';
const MAX_IN_FLIGHT_STT = 2;
const MAX_PENDING_SEGMENTS = 2;
const STT_TIMEOUT_MS = 5000;
const LATENCY_RING_CAPACITY = 50;
const REPEATED_FAILURE_THRESHOLD = 3;

function isSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg|EdgiOS|FxiOS|OPR|Android/i.test(ua)
  );
}

function mapGetUserMediaError(err: unknown, locale: LocaleCode): VoiceError {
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
    return {
      code: 'MIC_PERMISSION_DENIED',
      message: pickL(
        locale,
        'Microphone permission denied. Allow mic access in your browser address bar.',
        '麦克风权限被拒绝，请在浏览器地址栏允许访问麦克风。'
      ),
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return {
      code: 'MIC_NOT_FOUND',
      message: pickL(
        locale,
        'No active microphone detected. Check your audio input device.',
        '未检测到可用的麦克风设备，请检查输入设备连接。'
      ),
    };
  }

  return {
    code: 'MIC_UNSUPPORTED',
    message: pickL(
      locale,
      'Microphone capture is unsupported in this browser context (requires Safari / Chrome / Edge over HTTPS or localhost).',
      '当前浏览器环境不支持麦克风采集（请使用 Safari / Chrome / Edge 及 HTTPS 或 localhost）。'
    ),
  };
}

function computePercentile(samples: readonly number[], p: number): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * p) - 1)
  );
  return Math.round(sorted[idx]);
}

/**
 * Fallback linear resampler used only when AudioWorklet fails or is unavailable
 * and we fall back to `ScriptProcessorNode`.
 */
class FallbackResampler16k {
  private readonly ratio: number;
  private readonly isDirect: boolean;
  private srcPos = 0;
  private prevSample = 0;

  private frame = new Float32Array(VAD_FRAME_SAMPLES);
  private frameOffset = 0;
  private sumSq = 0;

  constructor(inputSampleRate: number) {
    const safeRate = inputSampleRate > 0 ? inputSampleRate : 48000;
    this.ratio = safeRate / VAD_SAMPLE_RATE;
    this.isDirect = Math.abs(this.ratio - 1) < 1e-6;
  }

  process(
    channel0: Float32Array,
    onFrame: (samples: Float32Array, rms: number) => void
  ): void {
    const len = channel0.length;
    if (len === 0) return;

    if (this.isDirect) {
      for (let i = 0; i < len; i += 1) {
        this.pushSample(channel0[i], onFrame);
      }
      return;
    }

    while (this.srcPos < len - 1) {
      const idx = Math.floor(this.srcPos);
      const frac = this.srcPos - idx;
      const s0 = idx < 0 ? this.prevSample : channel0[idx];
      const s1 = channel0[idx + 1];
      this.pushSample(s0 + (s1 - s0) * frac, onFrame);
      this.srcPos += this.ratio;
    }

    this.prevSample = channel0[len - 1];
    this.srcPos -= len;
  }

  private pushSample(
    sample: number,
    onFrame: (samples: Float32Array, rms: number) => void
  ): void {
    this.frame[this.frameOffset] = sample;
    this.sumSq += sample * sample;
    this.frameOffset += 1;

    if (this.frameOffset === VAD_FRAME_SAMPLES) {
      const rms = Math.sqrt(this.sumSq / VAD_FRAME_SAMPLES);
      const out = this.frame;
      this.frame = new Float32Array(VAD_FRAME_SAMPLES);
      this.frameOffset = 0;
      this.sumSq = 0;
      onFrame(out, rms);
    }
  }
}

/**
 * Real microphone voice provider powered by AudioWorklet (with ScriptProcessor
 * fallback), adaptive VadEngine, client-side WAV encoding, and REST `/api/stt`.
 */
export class VadRestSttProvider implements VoiceProvider {
  private readonly sttUrl: string;
  private readonly vad = new VadEngine();

  private locale: LocaleCode = 'en-US';
  private mode: VoiceMode = 'active';
  private state: VoiceState = 'idle';
  private running = false;
  private speaking = false;
  private level = 0;
  private seq = 0;

  private lastRms = 0;
  private lastNoiseFloor = NOISE_FLOOR_INIT;
  private lastOpenThreshold = Math.max(
    MIN_OPEN_THRESHOLD,
    NOISE_FLOOR_INIT * OPEN_THRESHOLD_MULT
  );
  private lastEchoGuardActive = false;
  private usingFallbackScriptProcessor = false;

  private mediaStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;

  private inFlightStt = 0;
  private pendingSegments: VadSegment[] = [];
  private readonly activeControllers = new Set<AbortController>();
  private consecutiveFailures = 0;
  private lastSttLatencyMs: number | null = null;
  private readonly latencyRing: number[] = [];

  // Optional non-Safari SpeechRecognition fallback when cloud STT is unavailable
  // (Safari safety: never open webkitSpeechRecognition in parallel with getUserMedia)
  private speechRecognition: BrowserSpeechRecognition | null = null;
  private webSpeechFallbackActive = false;
  private webSpeechRestartTimer: ReturnType<typeof setTimeout> | null = null;
  private webSpeechDisabledByError = false;

  private readonly listeners: {
    [K in keyof VoiceProviderEvents]: Set<VoiceProviderEvents[K]>;
  } = {
    onset: new Set(),
    speaking: new Set(),
    utterance: new Set(),
    error: new Set(),
  };

  constructor(opts?: VadRestSttProviderOptions) {
    this.sttUrl = opts?.sttUrl?.trim() || '/api/stt';
  }

  async start(locale: LocaleCode): Promise<void> {
    if (this.running) {
      this.stop();
    }

    this.locale = locale;

    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const error: VoiceError = {
        code: 'MIC_UNSUPPORTED',
        message: pickL(
          this.locale,
          'Microphone capture is unsupported in this browser (requires HTTPS or localhost).',
          '当前浏览器不支持麦克风采集（需要 HTTPS 或 localhost 环境）。'
        ),
      };
      this.state = 'error';
      this.emit('error', error);
      throw new Error(error.code);
    }

    const audioGlobal = globalThis as AudioGlobal;
    const AudioContextCtor =
      audioGlobal.AudioContext || audioGlobal.webkitAudioContext;
    if (!AudioContextCtor) {
      const error: VoiceError = {
        code: 'MIC_UNSUPPORTED',
        message: pickL(
          this.locale,
          'Web Audio API is unavailable in this browser.',
          '当前浏览器不支持 Web Audio API。'
        ),
      };
      this.state = 'error';
      this.emit('error', error);
      throw new Error(error.code);
    }

    // Safari requires creating and resuming AudioContext synchronously within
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
        const errName = firstErr instanceof Error ? firstErr.name : '';
        if (
          errName === 'OverconstrainedError' ||
          errName === 'NotReadableError' ||
          errName === 'ConstraintNotSatisfiedError'
        ) {
          // Hackintosh / Safari fallback with relaxed constraints
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw firstErr;
        }
      }
    } catch (err) {
      void audioCtx.close().catch(() => {});
      const mapped = mapGetUserMediaError(err, this.locale);
      this.state = 'error';
      this.emit('error', mapped);
      throw err;
    }

    try {
      if (audioCtx.state !== 'running') {
        await audioCtx.resume();
      }

      audioCtx.onstatechange = () => {
        if (!this.running || this.audioCtx !== audioCtx) return;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }
      };

      const sourceNode = audioCtx.createMediaStreamSource(stream);
      const silentGainNode = audioCtx.createGain();
      silentGainNode.gain.value = 0;
      silentGainNode.connect(audioCtx.destination);

      let workletNode: AudioWorkletNode | null = null;
      let scriptNode: ScriptProcessorNode | null = null;
      let usingFallback = false;

      if (
        audioCtx.audioWorklet &&
        typeof AudioWorkletNode !== 'undefined'
      ) {
        try {
          await audioCtx.audioWorklet.addModule(WORKLET_URL);
          workletNode = new AudioWorkletNode(audioCtx, WORKLET_PROCESSOR_NAME);
          workletNode.port.onmessage = (
            event: MessageEvent<WorkletFrameMessage>
          ) => {
            const payload = event.data;
            if (!payload || !(payload.samples instanceof Float32Array)) return;
            this.handleFrame(payload.samples, payload.rms);
          };
          sourceNode.connect(workletNode);
          workletNode.connect(silentGainNode);
        } catch {
          workletNode = null;
        }
      }

      if (!workletNode) {
        usingFallback = true;
        const resampler = new FallbackResampler16k(audioCtx.sampleRate);
        const processorNode = audioCtx.createScriptProcessor(1024, 1, 1);
        processorNode.onaudioprocess = (event: AudioProcessingEvent) => {
          const input = event.inputBuffer.getChannelData(0);
          resampler.process(input, (samples, rms) => {
            this.handleFrame(samples, rms);
          });
        };
        sourceNode.connect(processorNode);
        processorNode.connect(silentGainNode);
        scriptNode = processorNode;
      }

      this.mediaStream = stream;
      this.audioCtx = audioCtx;
      this.sourceNode = sourceNode;
      this.workletNode = workletNode;
      this.scriptNode = scriptNode;
      this.silentGainNode = silentGainNode;
      this.usingFallbackScriptProcessor = usingFallback;

      this.vad.reset();
      this.vad.setMode(this.mode);
      this.consecutiveFailures = 0;
      this.pendingSegments = [];
      this.webSpeechFallbackActive = false;
      this.webSpeechDisabledByError = false;
      this.running = true;
      this.state = this.resolveInitialState();
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      void audioCtx.close().catch(() => {});
      const error: VoiceError = {
        code: 'MIC_UNSUPPORTED',
        message: pickL(
          this.locale,
          'Failed to initialize the microphone audio pipeline.',
          '初始化麦克风音频管线失败。'
        ),
      };
      this.state = 'error';
      this.emit('error', error);
      throw err;
    }
  }

  stop(): void {
    this.running = false;
    this.pendingSegments = [];
    this.stopWebSpeechFallback();

    for (const controller of this.activeControllers) {
      controller.abort();
    }
    this.activeControllers.clear();

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore disconnect errors during teardown
      }
      this.workletNode = null;
    }

    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      try {
        this.scriptNode.disconnect();
      } catch {
        // ignore disconnect errors during teardown
      }
      this.scriptNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore disconnect errors during teardown
      }
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore disconnect errors during teardown
      }
      this.silentGainNode = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      ctx.onstatechange = null;
      this.audioCtx = null;
      void ctx.close().catch(() => {});
    }

    this.vad.reset();
    this.level = 0;
    this.lastRms = 0;
    this.lastEchoGuardActive = false;
    this.setSpeakingState(false);
    this.state = 'idle';
  }

  setMode(mode: VoiceMode): void {
    this.mode = mode;
    this.vad.setMode(mode);

    if (mode === 'paused_focus') {
      this.setSpeakingState(false);
    }

    if (this.running) {
      this.state = this.resolveInitialState();
    }
  }

  async flushCharge(): Promise<void> {
    const charged = this.vad.flushChargeSegment();
    this.setSpeakingState(false);
    if (!this.running || !charged) {
      return;
    }

    const segment: VadSegment = {
      samples: charged.samples,
      durationMs: charged.durationMs,
      isCharged: true,
      chargeSec: charged.chargeSec,
    };

    if (this.inFlightStt < MAX_IN_FLIGHT_STT) {
      await this.uploadSegment(segment);
      return;
    }

    // Prioritize charged bursts at the front of the pending queue.
    this.pendingSegments.unshift(segment);
    while (this.pendingSegments.length > MAX_PENDING_SEGMENTS) {
      this.pendingSegments.pop();
    }
  }

  getLevel(): number {
    return this.level;
  }

  notifyLoudAudio(): void {
    this.vad.notifyLoudAudio();
    this.lastEchoGuardActive = this.vad.isEchoGuardActive();
    this.lastOpenThreshold = this.vad.getOpenThreshold();
  }

  /**
   * Deprecated no-op kept for VoiceProvider interface compatibility.
   * Client-side BYOK headers are disabled to prevent SSRF and rate-limit bypass.
   */
  setByokConfig(_cfg: Partial<ByokConfig>): void {
    void _cfg;
  }

  getDiagnostics(): VadDiagnostics {
    return {
      state: this.state,
      rms: this.lastRms,
      noiseFloor: this.lastNoiseFloor,
      openThreshold: this.lastOpenThreshold,
      echoGuardActive: this.lastEchoGuardActive,
      inFlightStt: this.inFlightStt,
      consecutiveFailures: this.consecutiveFailures,
      lastSttLatencyMs: this.lastSttLatencyMs,
      sttLatencyP50Ms: computePercentile(this.latencyRing, 0.5),
      sttLatencyP90Ms: computePercentile(this.latencyRing, 0.9),
      usingFallbackScriptProcessor: this.usingFallbackScriptProcessor,
    };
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

  private handleFrame(samples: Float32Array, rms?: number): void {
    if (!this.running) return;

    const result = this.vad.processFrame(samples, rms);
    this.lastRms = result.rms;
    this.lastNoiseFloor = result.noiseFloor;
    this.lastOpenThreshold = result.openThreshold;
    this.lastEchoGuardActive = result.echoGuardActive;
    this.state = result.state;
    this.level = Math.min(1, Math.max(0, result.rms * 5));

    this.setSpeakingState(result.speaking);

    if (
      result.onset &&
      this.mode !== 'paused_focus' &&
      this.mode !== 'picking'
    ) {
      this.emit('onset');
    }

    if (result.segment) {
      this.enqueueSegmentUpload(result.segment);
    }
  }

  private enqueueSegmentUpload(segment: VadSegment): void {
    if (!this.running) return;
    // When browser SpeechRecognition fallback is active (no cloud STT key),
    // skip redundant /api/stt uploads while keeping 0ms VAD voice bolts live.
    if (this.webSpeechFallbackActive) return;

    if (this.inFlightStt < MAX_IN_FLIGHT_STT) {
      void this.uploadSegment(segment);
      return;
    }

    // Drop oldest queued uncharged segment when saturated to keep latency fresh.
    this.pendingSegments.push(segment);
    while (this.pendingSegments.length > MAX_PENDING_SEGMENTS) {
      this.pendingSegments.shift();
    }
  }

  private async uploadSegment(segment: VadSegment): Promise<void> {
    if (!this.running) return;

    this.inFlightStt += 1;
    const controller = new AbortController();
    this.activeControllers.add(controller);
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, STT_TIMEOUT_MS);

    const startMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    try {
      const wavBlob = encodeWavBlob(segment.samples, VAD_SAMPLE_RATE);
      const formData = new FormData();
      formData.append('file', wavBlob, 'utterance.wav');
      formData.append('locale', this.locale);

      const response = await fetch(this.sttUrl, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      const elapsedMs = Math.max(
        0,
        Math.round(
          (typeof performance !== 'undefined'
            ? performance.now()
            : Date.now()) - startMs
        )
      );

      if (!this.running) return;

      if (response.status === 429) {
        this.recordSttFailure(
          'STT_RATE_LIMITED',
          pickL(
            this.locale,
            'Speech API rate-limited. Please retry in a moment.',
            '语音识别请求过于频繁，请稍后再试。'
          )
        );
        return;
      }

      let data: SttApiResponse | null = null;
      try {
        data = (await response.json()) as SttApiResponse;
      } catch {
        data = null;
      }

      if (!response.ok || !data || data.ok !== true) {
        const errorToken = data?.code || data?.error;
        const mappedCode: VoiceErrorCode =
          errorToken === 'STT_RATE_LIMITED'
            ? 'STT_RATE_LIMITED'
            : errorToken === 'STT_TIMEOUT'
              ? 'STT_TIMEOUT'
              : 'STT_UNAVAILABLE';

        // If cloud STT is unavailable (503 / fallbackRecommended), activate
        // built-in browser SpeechRecognition on non-Safari browsers only
        // (Safari safety: never run webkitSpeechRecognition alongside getUserMedia).
        if (
          (mappedCode === 'STT_UNAVAILABLE' ||
            response.status === 503 ||
            data?.fallbackRecommended === true) &&
          this.tryStartWebSpeechFallback()
        ) {
          this.emit('error', {
            code: 'STT_UNAVAILABLE',
            message: pickL(
              this.locale,
              'Cloud STT unavailable — switched automatically to built-in browser speech recognition.',
              '云端语音识别暂不可用：已自动切换为浏览器内置语音识别。'
            ),
          });
          return;
        }

        this.recordSttFailure(
          mappedCode,
          data?.message ||
            data?.error ||
            pickL(
              this.locale,
              'Speech recognition unavailable — continue with Mock Voice (Shift+D).',
              '语音识别暂不可用，可继续使用文本模拟（Shift+D）。'
            )
        );
        return;
      }

      this.consecutiveFailures = 0;
      this.recordLatency(elapsedMs);

      const cleanedText = stripSenseVoiceTags(
        typeof data.text === 'string' ? data.text : ''
      );
      if (!cleanedText) {
        return;
      }

      this.seq += 1;
      const utterance: UtteranceResult = {
        id: `stt-${this.seq}`,
        seq: this.seq,
        text: cleanedText,
        durationMs: segment.durationMs,
        isCharged: segment.isCharged,
        chargeSec: segment.chargeSec,
        sttLatencyMs: elapsedMs,
        source: 'stt',
      };
      this.emit('utterance', utterance);
    } catch (err) {
      if (!this.running) return;

      const isAbort =
        err instanceof Error &&
        (err.name === 'AbortError' || err.name === 'TimeoutError');
      if (isAbort) {
        this.recordSttFailure(
          'STT_TIMEOUT',
          pickL(
            this.locale,
            'Speech recognition request timed out (>5s).',
            '语音识别请求超时（>5s）。'
          )
        );
      } else {
        this.recordSttFailure(
          'STT_NETWORK_ERROR',
          pickL(
            this.locale,
            'Speech recognition network error — please check your connection.',
            '语音识别网络异常，请检查网络连接。'
          )
        );
      }
    } finally {
      clearTimeout(timeoutId);
      this.activeControllers.delete(controller);
      this.inFlightStt = Math.max(0, this.inFlightStt - 1);

      if (
        this.running &&
        this.pendingSegments.length > 0 &&
        this.inFlightStt < MAX_IN_FLIGHT_STT
      ) {
        const next = this.pendingSegments.shift();
        if (next) {
          void this.uploadSegment(next);
        }
      }
    }
  }

  private recordLatency(latencyMs: number): void {
    this.lastSttLatencyMs = latencyMs;
    this.latencyRing.push(latencyMs);
    if (this.latencyRing.length > LATENCY_RING_CAPACITY) {
      this.latencyRing.shift();
    }
  }

  private recordSttFailure(code: VoiceErrorCode, message: string): void {
    this.consecutiveFailures += 1;
    this.emit('error', { code, message });

    if (this.consecutiveFailures >= REPEATED_FAILURE_THRESHOLD) {
      this.emit('error', {
        code: 'STT_REPEATED_FAILURE',
        message: pickL(
          this.locale,
          'Speech recognition failed repeatedly — open Mock Voice (Shift+D).',
          '语音识别连续失败，可展开文本模拟（Shift+D）。'
        ),
      });
    }
  }

  private tryStartWebSpeechFallback(): boolean {
    if (this.webSpeechFallbackActive) return true;
    if (this.webSpeechDisabledByError || !this.running) return false;

    // Safari safety guard: running webkitSpeechRecognition in parallel with an
    // active getUserMedia MediaStream corrupts/stalls Safari audio capture.
    if (isSafariBrowser() && this.mediaStream !== null) {
      return false;
    }

    const audioGlobal = globalThis as AudioGlobal;
    const SpeechCtor =
      audioGlobal.SpeechRecognition || audioGlobal.webkitSpeechRecognition;
    if (!SpeechCtor) return false;

    try {
      const recognition = new SpeechCtor();
      recognition.lang = this.locale;
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
        if (!this.running || !this.webSpeechFallbackActive) return;
        const results = event.results;
        if (!results) return;
        const startIdx = Math.max(0, event.resultIndex ?? 0);
        for (let i = startIdx; i < results.length; i += 1) {
          const res = results[i];
          if (!res || !res.isFinal) continue;
          const raw = res[0]?.transcript ?? '';
          const cleanedText = stripSenseVoiceTags(raw);
          if (!cleanedText) continue;

          this.seq += 1;
          const utterance: UtteranceResult = {
            id: `webspeech-${this.seq}`,
            seq: this.seq,
            text: cleanedText,
            durationMs: Math.max(400, cleanedText.length * 140),
            isCharged: this.mode === 'charging',
            chargeSec: 0,
            sttLatencyMs: 0,
            source: 'webspeech',
          };
          this.emit('utterance', utterance);
        }
      };

      recognition.onerror = (evt: { error?: string }) => {
        const errType = evt?.error ?? '';
        if (
          errType === 'not-allowed' ||
          errType === 'service-not-allowed' ||
          errType === 'language-not-supported'
        ) {
          this.webSpeechDisabledByError = true;
          this.stopWebSpeechFallback();
        }
      };

      recognition.onend = () => {
        if (
          !this.running ||
          !this.webSpeechFallbackActive ||
          this.webSpeechDisabledByError
        ) {
          return;
        }
        if (this.webSpeechRestartTimer) {
          clearTimeout(this.webSpeechRestartTimer);
        }
        this.webSpeechRestartTimer = setTimeout(() => {
          this.webSpeechRestartTimer = null;
          if (
            !this.running ||
            !this.webSpeechFallbackActive ||
            this.speechRecognition !== recognition
          ) {
            return;
          }
          try {
            recognition.start();
          } catch {
            // Ignore restart race if already active
          }
        }, 250);
      };

      recognition.start();
      this.speechRecognition = recognition;
      this.webSpeechFallbackActive = true;
      return true;
    } catch {
      this.webSpeechDisabledByError = true;
      return false;
    }
  }

  private stopWebSpeechFallback(): void {
    this.webSpeechFallbackActive = false;
    if (this.webSpeechRestartTimer) {
      clearTimeout(this.webSpeechRestartTimer);
      this.webSpeechRestartTimer = null;
    }
    if (this.speechRecognition) {
      const rec = this.speechRecognition;
      this.speechRecognition = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
    }
  }

  private resolveInitialState(): VoiceState {
    if (this.mode === 'paused_focus') return 'paused_focus';
    if (this.mode === 'charging') return 'charging';
    if (this.mode === 'picking') return 'picking';
    return this.speaking ? 'speaking' : 'listening';
  }

  private setSpeakingState(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    this.emit('speaking', next);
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
