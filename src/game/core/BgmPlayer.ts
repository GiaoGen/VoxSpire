import { ENGINE_CONSTANTS } from './constants';

type BrowserWindowWithWebkitAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

const DEFAULT_BGM_URL = '/audio/bgm_battle.ogg';
const MASTER_UNMUTED_GAIN = 0.28;
const BOSS_PLAYBACK_RATE = 1.07;
const BOSS_INTENSITY_GAIN = 1.14;
const BOSS_RAMP_SEC = 0.55;
const MIN_EXP_VALUE = 0.0001;

let cachedOggSupport: boolean | null = null;

/**
 * Detects whether the current browser natively decodes Ogg Vorbis audio.
 * Safari (macOS & iOS) returns empty string and should use MP3 tracks directly.
 */
export function browserSupportsOggVorbis(): boolean {
  if (cachedOggSupport !== null) return cachedOggSupport;
  if (typeof document === 'undefined') return true;
  try {
    const audio = document.createElement('audio');
    if (!audio || typeof audio.canPlayType !== 'function') {
      cachedOggSupport = false;
      return false;
    }
    const support = audio.canPlayType('audio/ogg; codecs="vorbis"');
    cachedOggSupport = support === 'probably' || support === 'maybe';
    return cachedOggSupport;
  } catch {
    cachedOggSupport = false;
    return false;
  }
}

/**
 * Resolves ordered audio URL candidates for cross-browser playback (Safari MP3 + Chrome OGG).
 */
export function resolveAudioUrlCandidates(
  url: string,
  oggSupported: boolean = browserSupportsOggVorbis()
): string[] {
  if (/\.ogg$/i.test(url)) {
    const mp3Url = url.replace(/\.ogg$/i, '.mp3');
    return oggSupported ? [url, mp3Url] : [mp3Url, url];
  }
  return [url];
}

function decodeAudioDataSafe(
  ctx: AudioContext,
  buffer: ArrayBuffer
): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    try {
      const maybePromise = ctx.decodeAudioData(
        buffer,
        (decoded) => resolve(decoded),
        (err) => reject(err ?? new Error('Audio decode failed'))
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * SSR-safe Web Audio API looping BGM player with speaking ducking (-8dB),
 * Space Focus lowpass sweep (16000Hz <-> 800Hz), and Stage 4 L4+ Boss intensity
 * modulation (smooth playbackRate 1.0 -> 1.07 & subtle gain lift on existing bgm_battle.ogg).
 *
 * Signal chain:
 * AudioBufferSourceNode (loop=true, playbackRate 1.0 / 1.07)
 *   -> lowpass BiquadFilterNode (16000Hz / 800Hz)
 *   -> duckGain (1.0 / 0.398 [-8dB])
 *   -> intensityGain (1.0 / 1.14)
 *   -> masterGain (0.28 / 0)
 *   -> ctx.destination
 */
export class BgmPlayer {
  private ctx: AudioContext | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private duckGain: GainNode | null = null;
  private intensityGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly inflightLoads = new Map<
    string,
    Promise<AudioBuffer | null>
  >();

  private desiredUrl: string = DEFAULT_BGM_URL;
  private activeUrl: string | null = null;
  private pendingUrl: string | null = null;
  private playGeneration = 0;
  private muted = false;
  private volume = 1.0;
  private speaking = false;
  private focusActive = false;
  private bossIntensity = false;
  private destroyed = false;

  unlockAndPlay(url?: string): void {
    if (this.destroyed || typeof window === 'undefined') return;
    const targetUrl = url ?? this.desiredUrl;
    this.desiredUrl = targetUrl;

    try {
      const ctx = this.ensureContext();
      if (!ctx) return;

      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
      this.applyMasterGain();

      // Already playing or loading this exact track: never stack duplicate loops.
      if (this.source && this.activeUrl === targetUrl) {
        return;
      }
      if (this.pendingUrl === targetUrl) {
        return;
      }

      const generation = ++this.playGeneration;
      this.pendingUrl = targetUrl;

      const cached = this.bufferCache.get(targetUrl);
      if (cached) {
        this.pendingUrl = null;
        this.startLoopBuffer(ctx, cached, targetUrl, generation);
        return;
      }

      void this.loadBuffer(ctx, targetUrl).then((buffer) => {
        if (this.pendingUrl === targetUrl) {
          this.pendingUrl = null;
        }
        if (!buffer || this.destroyed || generation !== this.playGeneration) {
          return;
        }
        if (!this.ctx || this.ctx !== ctx) return;
        this.startLoopBuffer(ctx, buffer, targetUrl, generation);
      });
    } catch {
      // Ignore unavailable audio environments gracefully
    }
  }

  /**
   * Seamlessly switches the looping BGM track (e.g. `/audio/bgm_lobby.ogg` <-> `/audio/bgm_battle.ogg`)
   * without ever overlapping two AudioBufferSourceNode loops.
   */
  switchTrack(url: string): void {
    if (this.destroyed) return;
    this.desiredUrl = url;
    if (this.activeUrl === url && this.source) {
      if (this.ctx && this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    this.unlockAndPlay(url);
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.applyMasterGain();
  }

  getVolume(): number {
    return this.volume;
  }

  setSpeakingDuck(speaking: boolean): void {
    this.speaking = speaking;
    const ctx = this.ctx;
    const duck = this.duckGain;
    if (!ctx || !duck) return;

    try {
      const now = ctx.currentTime;
      const target = speaking ? ENGINE_CONSTANTS.BGM_SPEECH_DUCK_GAIN : 1.0;
      const current = Math.max(MIN_EXP_VALUE, duck.gain.value);
      duck.gain.cancelScheduledValues(now);
      duck.gain.setValueAtTime(current, now);
      duck.gain.exponentialRampToValueAtTime(
        Math.max(MIN_EXP_VALUE, target),
        now + ENGINE_CONSTANTS.AUDIO_DUCK_RAMP_SEC
      );
    } catch {
      // No-op
    }
  }

  setFocusLowpass(active: boolean): void {
    this.focusActive = active;
    const ctx = this.ctx;
    const filter = this.lowpassFilter;
    if (!ctx || !filter) return;

    try {
      const now = ctx.currentTime;
      const target = active
        ? ENGINE_CONSTANTS.LOWPASS_FOCUS_HZ
        : ENGINE_CONSTANTS.LOWPASS_NORMAL_HZ;
      const current = Math.max(20, filter.frequency.value);
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setValueAtTime(current, now);
      filter.frequency.exponentialRampToValueAtTime(
        target,
        now + ENGINE_CONSTANTS.AUDIO_DUCK_RAMP_SEC
      );
    } catch {
      // No-op
    }
  }

  setBossIntensity(isBoss: boolean): void {
    this.bossIntensity = isBoss;
    const ctx = this.ctx;
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const targetRate = isBoss ? BOSS_PLAYBACK_RATE : 1.0;
      const targetGain = isBoss ? BOSS_INTENSITY_GAIN : 1.0;

      if (this.source) {
        const curRate = Math.max(0.5, this.source.playbackRate.value);
        this.source.playbackRate.cancelScheduledValues(now);
        this.source.playbackRate.setValueAtTime(curRate, now);
        this.source.playbackRate.linearRampToValueAtTime(
          targetRate,
          now + BOSS_RAMP_SEC
        );
      }

      if (this.intensityGain) {
        const curGain = Math.max(MIN_EXP_VALUE, this.intensityGain.gain.value);
        this.intensityGain.gain.cancelScheduledValues(now);
        this.intensityGain.gain.setValueAtTime(curGain, now);
        this.intensityGain.gain.linearRampToValueAtTime(
          targetGain,
          now + BOSS_RAMP_SEC
        );
      }
    } catch {
      // No-op
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;

    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : MASTER_UNMUTED_GAIN * this.volume,
        now
      );
    } catch {
      // No-op
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  destroy(): void {
    this.destroyed = true;
    this.playGeneration += 1;
    this.pendingUrl = null;
    this.activeUrl = null;

    this.stopCurrentSource();
    this.bufferCache.clear();
    this.inflightLoads.clear();

    this.lowpassFilter = null;
    this.duckGain = null;
    this.intensityGain = null;
    this.masterGain = null;

    if (this.ctx) {
      const toClose = this.ctx;
      this.ctx = null;
      void toClose.close().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const win = window as BrowserWindowWithWebkitAudio;
    const AudioCtxCtor = win.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtxCtor) return null;

    const ctx = new AudioCtxCtor();
    const now = ctx.currentTime;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.Q.setValueAtTime(0.707, now);
    lowpass.frequency.setValueAtTime(
      this.focusActive
        ? ENGINE_CONSTANTS.LOWPASS_FOCUS_HZ
        : ENGINE_CONSTANTS.LOWPASS_NORMAL_HZ,
      now
    );

    const duck = ctx.createGain();
    duck.gain.setValueAtTime(
      this.speaking ? ENGINE_CONSTANTS.BGM_SPEECH_DUCK_GAIN : 1.0,
      now
    );

    const intensity = ctx.createGain();
    intensity.gain.setValueAtTime(
      this.bossIntensity ? BOSS_INTENSITY_GAIN : 1.0,
      now
    );

    const master = ctx.createGain();
    master.gain.setValueAtTime(
      this.muted ? 0 : MASTER_UNMUTED_GAIN * this.volume,
      now
    );

    lowpass.connect(duck);
    duck.connect(intensity);
    intensity.connect(master);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.lowpassFilter = lowpass;
    this.duckGain = duck;
    this.intensityGain = intensity;
    this.masterGain = master;

    // Safari may mark output AudioContext as 'interrupted' when mic opens;
    // try gently resuming when transitioning out of interruption.
    ctx.onstatechange = () => {
      if (this.destroyed || this.ctx !== ctx) return;
      if (ctx.state === 'suspended' && this.source && !this.muted) {
        void ctx.resume().catch(() => {});
      }
    };

    return ctx;
  }

  private async loadBuffer(
    ctx: AudioContext,
    url: string
  ): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    const inflight = this.inflightLoads.get(url);
    if (inflight) return inflight;

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const candidates = resolveAudioUrlCandidates(url);
        for (const candidateUrl of candidates) {
          try {
            const res = await fetch(candidateUrl);
            if (!res.ok) continue;
            const arrayBuf = await res.arrayBuffer();
            if (this.destroyed || this.ctx !== ctx) return null;
            const decoded = await decodeAudioDataSafe(ctx, arrayBuf.slice(0));
            if (!this.destroyed) {
              this.bufferCache.set(url, decoded);
            }
            return decoded;
          } catch {
            // Try next format candidate (e.g. .ogg -> .mp3 on Safari)
          }
        }
        return null;
      } finally {
        this.inflightLoads.delete(url);
      }
    })();

    this.inflightLoads.set(url, promise);
    return promise;
  }

  private startLoopBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    url: string,
    generation: number
  ): void {
    if (
      this.destroyed ||
      generation !== this.playGeneration ||
      !this.lowpassFilter
    ) {
      return;
    }

    // Stop any previous source before starting the new loop.
    this.stopCurrentSource();

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.setValueAtTime(
        this.bossIntensity ? BOSS_PLAYBACK_RATE : 1.0,
        ctx.currentTime
      );
      src.connect(this.lowpassFilter);
      src.onended = () => {
        if (this.source === src) {
          this.source = null;
          this.activeUrl = null;
        }
      };
      src.start(0);
      this.source = src;
      this.activeUrl = url;
    } catch {
      this.source = null;
      this.activeUrl = null;
    }
  }

  private stopCurrentSource(): void {
    if (!this.source) return;
    const prev = this.source;
    this.source = null;
    this.activeUrl = null;
    try {
      prev.onended = null;
      prev.stop();
    } catch {
      // Source may already be stopped
    }
    try {
      prev.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
}
