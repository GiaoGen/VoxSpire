import type { LocaleCode } from '@/locales/types';

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'speaking'
  | 'paused_focus'
  | 'charging'
  | 'picking'
  | 'error';

export type VoiceMode = 'active' | 'paused_focus' | 'charging' | 'picking';

export type VoiceInputSource = 'mic' | 'mock';

export type VoiceErrorCode =
  | 'MIC_PERMISSION_DENIED'
  | 'MIC_NOT_FOUND'
  | 'MIC_UNSUPPORTED'
  | 'STT_UNAVAILABLE'
  | 'STT_TIMEOUT'
  | 'STT_RATE_LIMITED'
  | 'STT_NETWORK_ERROR'
  | 'STT_REPEATED_FAILURE';

export interface VoiceError {
  code: VoiceErrorCode | string;
  message: string;
}

export interface ByokConfig {
  apiKey: string;
  baseUrl: string;
  sttModel: string;
  llmModelFast?: string;
  llmModelSmart?: string;
}

export interface VadDiagnostics {
  state: VoiceState;
  rms: number;
  noiseFloor: number;
  openThreshold: number;
  echoGuardActive: boolean;
  inFlightStt: number;
  consecutiveFailures: number;
  lastSttLatencyMs: number | null;
  sttLatencyP50Ms: number | null;
  sttLatencyP90Ms: number | null;
  usingFallbackScriptProcessor?: boolean;
}

export interface UtteranceResult {
  id: string;
  seq: number;
  text: string;
  durationMs: number;
  isCharged: boolean;
  chargeSec: number;
  sttLatencyMs: number;
  source: 'stt' | 'mock' | 'webspeech';
  /**
   * CR-010: Optional AI-curated / pre-converted phrases or words worthy of visual display
   * on monster impact. When omitted (Stage 1-2), CombatSystem uses density.contentUnits
   * only when density.isValid is true.
   */
  convertedWords?: string[];
  /**
   * CR-010: Marks an utterance as a Wow Point triggering a full-screen ultimate strike.
   */
  isWow?: boolean;
  wowType?: 'ANALOGY' | 'REBUTTAL' | 'HUMOR' | 'INSIGHT' | 'STORY';
  wowQuote?: string;
}

export interface VoiceProviderEvents {
  onset: () => void;
  speaking: (speaking: boolean) => void;
  utterance: (utterance: UtteranceResult) => void;
  error: (error: VoiceError) => void;
}

export interface VoiceProvider {
  start(locale: LocaleCode): Promise<void>;
  stop(): void;
  setMode(mode: VoiceMode): void;
  flushCharge(): Promise<void>;
  getLevel(): number;
  notifyLoudAudio?(): void;
  setByokConfig?(config: Partial<ByokConfig>): void;
  getDiagnostics?(): VadDiagnostics;
  on<K extends keyof VoiceProviderEvents>(
    evt: K,
    cb: VoiceProviderEvents[K]
  ): () => void;
}
