import type { LocaleCode } from '@/locales/types';
import type { VadDiagnostics, VoiceInputSource } from '@/voice/types';
import type {
  HeroId,
  LastUtteranceTelemetry,
  PlaytestReport,
  PlaytestUtteranceLog,
  TelemetrySnapshot,
  WeaponTier,
} from '../core/types';

export interface TelemetryCounts {
  monsterCount: number;
  projectileCount: number;
  particleCount: number;
  coinCount: number;
  timeScale: number;
  lightRadius: number;
  rendererInfo?: string;
  vad?: VadDiagnostics;
  estimatedVineEnergyPerMin?: number;
  aiInFlight?: boolean;
  aiSource?: 'llm' | 'fallback' | 'idle';
  activeBubblesCount?: number;
  wowCooldownRemainingSec?: number;
}

export interface PlaytestReportMeta {
  heroId: HeroId;
  weaponTier: WeaponTier;
  locale: LocaleCode;
  voiceInputSource: VoiceInputSource;
  durationSec: number;
  kills: number;
  coins: number;
  estimatedVineEnergyTotal: number;
  sttLatencyP50Ms: number | null;
  sttLatencyP90Ms: number | null;
}

const WINDOW_SIZE = 60;
const MAX_UTTERANCE_LOG = 1000;

export const DEFAULT_VAD_DIAGNOSTICS: VadDiagnostics = {
  state: 'idle',
  rms: 0,
  noiseFloor: 0.008,
  openThreshold: 0.02,
  echoGuardActive: false,
  inFlightStt: 0,
  consecutiveFailures: 0,
  lastSttLatencyMs: null,
  sttLatencyP50Ms: null,
  sttLatencyP90Ms: null,
};

/**
 * Rolling frame-time, FPS, effectiveDt, utterance telemetry, and Gate 1
 * playtest report exporter feeding the F3 debug panel at <= 15Hz.
 */
export class Telemetry {
  private readonly rawSamples = new Float64Array(WINDOW_SIZE);
  private readonly effSamples = new Float64Array(WINDOW_SIZE);
  private sampleCount = 0;
  private cursor = 0;
  private rawSum = 0;
  private effSum = 0;

  private totalFrames = 0;
  private totalRawSec = 0;

  private lastUtterance: LastUtteranceTelemetry | null = null;
  private readonly utteranceLog: PlaytestUtteranceLog[] = [];

  recordFrame(rawDtSec: number, effectiveDtSec: number): void {
    const safeRaw = Number.isFinite(rawDtSec) && rawDtSec > 0 ? rawDtSec : 0;
    const safeEff =
      Number.isFinite(effectiveDtSec) && effectiveDtSec >= 0
        ? effectiveDtSec
        : 0;

    if (this.sampleCount === WINDOW_SIZE) {
      this.rawSum -= this.rawSamples[this.cursor];
      this.effSum -= this.effSamples[this.cursor];
    } else {
      this.sampleCount += 1;
    }

    this.rawSamples[this.cursor] = safeRaw;
    this.effSamples[this.cursor] = safeEff;
    this.rawSum += safeRaw;
    this.effSum += safeEff;
    this.cursor = (this.cursor + 1) % WINDOW_SIZE;

    if (safeRaw > 0) {
      this.totalFrames += 1;
      this.totalRawSec += safeRaw;
    }
  }

  setLastUtterance(data: LastUtteranceTelemetry | null): void {
    this.lastUtterance = data;
  }

  recordUtteranceLog(entry: PlaytestUtteranceLog): void {
    if (this.utteranceLog.length >= MAX_UTTERANCE_LOG) {
      this.utteranceLog.shift();
    }
    this.utteranceLog.push(entry);
  }

  buildSnapshot(counts: TelemetryCounts): TelemetrySnapshot {
    const avgRawSec =
      this.sampleCount > 0 ? this.rawSum / this.sampleCount : 1 / 60;
    const avgEffSec =
      this.sampleCount > 0 ? this.effSum / this.sampleCount : 1 / 60;

    const fps =
      avgRawSec > 0 ? Math.min(240, Math.max(0, Math.round(1 / avgRawSec))) : 60;

    return {
      fps,
      frameTimeMs: Number((avgRawSec * 1000).toFixed(2)),
      effectiveDtMs: Number((avgEffSec * 1000).toFixed(2)),
      monsterCount: counts.monsterCount,
      projectileCount: counts.projectileCount,
      particleCount: counts.particleCount,
      coinCount: counts.coinCount,
      timeScale: Number(counts.timeScale.toFixed(2)),
      lightRadius: Math.round(counts.lightRadius),
      rendererInfo: counts.rendererInfo,
      vad: counts.vad ?? DEFAULT_VAD_DIAGNOSTICS,
      estimatedVineEnergyPerMin: Number(
        (counts.estimatedVineEnergyPerMin ?? 0).toFixed(1)
      ),
      aiInFlight: Boolean(counts.aiInFlight),
      aiSource: counts.aiSource ?? 'idle',
      activeBubblesCount: counts.activeBubblesCount ?? 0,
      wowCooldownRemainingSec: Number(
        (counts.wowCooldownRemainingSec ?? 0).toFixed(1)
      ),
      lastUtterance: this.lastUtterance,
    };
  }

  buildPlaytestReport(meta: PlaytestReportMeta): PlaytestReport {
    let validUtterances = 0;
    let fillerUtterances = 0;
    let validBulletSum = 0;
    let fillerBulletSum = 0;

    for (let i = 0; i < this.utteranceLog.length; i++) {
      const u = this.utteranceLog[i];
      if (u.isValid) {
        validUtterances += 1;
        validBulletSum += u.bulletCount;
      } else {
        fillerUtterances += 1;
        fillerBulletSum += u.bulletCount;
      }
    }

    const avgValidBullets =
      validUtterances > 0
        ? Number((validBulletSum / validUtterances).toFixed(2))
        : 0;
    const avgFillerBullets =
      fillerUtterances > 0
        ? Number((fillerBulletSum / fillerUtterances).toFixed(2))
        : 0;

    const safeDuration = Math.max(0, meta.durationSec);
    const estimatedVineEnergyPerMin =
      safeDuration > 0.5
        ? Number(((meta.estimatedVineEnergyTotal / safeDuration) * 60).toFixed(1))
        : 0;

    const avgFps =
      this.totalRawSec > 0
        ? Math.min(
            240,
            Math.max(0, Number((this.totalFrames / this.totalRawSec).toFixed(1)))
          )
        : 60;

    return {
      exportedAt: new Date().toISOString(),
      heroId: meta.heroId,
      weaponTier: meta.weaponTier,
      locale: meta.locale,
      voiceInputSource: meta.voiceInputSource,
      durationSec: Number(safeDuration.toFixed(2)),
      kills: meta.kills,
      coins: meta.coins,
      estimatedVineEnergyTotal: meta.estimatedVineEnergyTotal,
      estimatedVineEnergyPerMin,
      validUtterances,
      fillerUtterances,
      avgValidBullets,
      avgFillerBullets,
      sttLatencyP50Ms: meta.sttLatencyP50Ms,
      sttLatencyP90Ms: meta.sttLatencyP90Ms,
      avgFps,
      utterances: [...this.utteranceLog],
    };
  }

  reset(): void {
    this.rawSamples.fill(0);
    this.effSamples.fill(0);
    this.sampleCount = 0;
    this.cursor = 0;
    this.rawSum = 0;
    this.effSum = 0;
    this.totalFrames = 0;
    this.totalRawSec = 0;
    this.lastUtterance = null;
    this.utteranceLog.length = 0;
  }
}
