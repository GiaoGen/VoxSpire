import { create } from 'zustand';
import type { EngineSnapshot } from '@/game/core/types';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { ByokConfig, VadDiagnostics } from '@/voice/types';

export const BYOK_STORAGE_KEY = 'voxspire_byok_v1';

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  apiKey: '',
  baseUrl: 'https://api.siliconflow.cn/v1',
  sttModel: 'FunAudioLLM/SenseVoiceSmall',
  llmModelFast: 'Qwen/Qwen2.5-14B-Instruct',
  llmModelSmart: 'deepseek-ai/DeepSeek-V3',
};

export function loadByokFromStorage(): ByokConfig {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_BYOK_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BYOK_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ByokConfig> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_BYOK_CONFIG };
    }
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : DEFAULT_BYOK_CONFIG.baseUrl,
      sttModel:
        typeof parsed.sttModel === 'string' && parsed.sttModel.trim()
          ? parsed.sttModel.trim()
          : DEFAULT_BYOK_CONFIG.sttModel,
      llmModelFast:
        typeof parsed.llmModelFast === 'string' && parsed.llmModelFast.trim()
          ? parsed.llmModelFast.trim()
          : DEFAULT_BYOK_CONFIG.llmModelFast,
      llmModelSmart:
        typeof parsed.llmModelSmart === 'string' && parsed.llmModelSmart.trim()
          ? parsed.llmModelSmart.trim()
          : DEFAULT_BYOK_CONFIG.llmModelSmart,
    };
  } catch {
    return { ...DEFAULT_BYOK_CONFIG };
  }
}

export function saveByokToStorage(config: ByokConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const INITIAL_VAD_DIAGNOSTICS: VadDiagnostics = {
  state: 'idle',
  rms: 0,
  noiseFloor: 0.008,
  openThreshold: 0.015,
  echoGuardActive: false,
  inFlightStt: 0,
  consecutiveFailures: 0,
  lastSttLatencyMs: null,
  sttLatencyP50Ms: null,
  sttLatencyP90Ms: null,
  usingFallbackScriptProcessor: false,
};

export const INITIAL_ENGINE_SNAPSHOT: EngineSnapshot = {
  ready: false,
  heroId: 'acorn_knight',
  weaponId: 'knight_acorn_blade',
  weaponRefine: 0,
  weaponTier: 1,
  weaponLevel: 1,
  locale: 'en-US',
  hp: 100,
  maxHp: 100,
  coins: 0,
  kills: 0,
  defenseBreaks: 0,
  wowCount: 0,
  rangerCombo: 0,
  speaking: false,
  speechShieldActive: false,
  voiceLevel: 0,
  voiceInputSource: 'mock',
  micActive: false,
  micErrorCode: null,
  sttNotice: null,
  focusState: 'NORMAL',
  inspirationSec: ENGINE_CONSTANTS.INSPIRATION_MAX_SEC,
  maxInspirationSec: ENGINE_CONSTANTS.INSPIRATION_MAX_SEC,
  chargeUnlocked: false,
  chargeElapsedSec: 0,
  maxChargeSec: ENGINE_CONSTANTS.CHARGE_MAX_SEC,
  activeSpark: null,
  bgmMuted: false,
  cards: [],
  autoCastCards: true,
  activeBuffs: {
    overloadRemainingSec: 0,
    speechlessRemainingSec: 0,
    stormRemainingSec: 0,
    frostRemainingSec: 0,
  },
  activeBubbleHintKeyword: null,
  activeBubbleHintText: null,
  mode: 'free',
  difficulty: 'standard',
  mapId: 'thorn_hive',
  topicId: 'hot_dog_sandwich',
  topicTitle: '',
  runPhase: 'RUN_INTRO',
  floor: 3,
  layerId: 'thorn_hive',
  layerName: 'Thorn Hive',
  layerIntroTitle: null,
  heroLevel: 1,
  score: 0,
  combatScore: 0,
  fluencyScore: 0,
  aiContentScore: 0,
  speechCombo: 0,
  comboMult: 1,
  avgContentQuality: 0,
  recentBonusPopup: null,
  lastScoreBurst: null,
  fever: {
    charge: 0,
    active: false,
    remainingSec: 0,
    totalSec: 8,
  },
  equippedGear: {},
  lowHpDesperation: false,
  wave: 1,
  totalWaves: null,
  waveMonstersRemaining: 0,
  waveMonstersTotal: 0,
  waveTimeRemainingSec: 55,
  wavesUntilRest: 3,
  threatLevel: 1,
  nextSupplyScore: 450,
  supplyProgress: 0,
  targetFloorScore: 450,
  floorStartScore: 0,
  elitesRemaining: 0,
  elitesTotal: 0,
  elitesShaken: false,
  portraitTransition: null,
  intermission: null,
  activeWaveRebuttal: null,
  adhd: null,
  combatFeed: [],
  freeDurationSec: 0,
  remainingTimeSec: null,
  isFinalCountdown: false,
  upgradeChoices: [],
  shop: null,
  ownedUpgrades: {},
  boss: null,
  tutorial: null,
  dead: false,
  elapsedSec: 0,
  lastSubtitle: '',
  wowBannerText: null,
  wowBannerType: null,
  debugPolygon: false,
  grayscale: false,
  telemetry: {
    fps: 60,
    frameTimeMs: 16.7,
    effectiveDtMs: 16.7,
    monsterCount: 0,
    projectileCount: 0,
    particleCount: 0,
    coinCount: 0,
    timeScale: 1,
    lightRadius: ENGINE_CONSTANTS.LIGHT_BASE_RADIUS,
    rendererInfo: '',
    vad: INITIAL_VAD_DIAGNOSTICS,
    estimatedVineEnergyPerMin: 0,
    aiInFlight: false,
    aiSource: 'idle',
    activeBubblesCount: 0,
    wowCooldownRemainingSec: 0,
    lastUtterance: null,
  },
};

export interface GameStoreState {
  snapshot: EngineSnapshot;
  debugBarOpen: boolean;
  telemetryOpen: boolean;
  grayscale: boolean;
  mockLatencyMs: number;
  byok: ByokConfig;
  micGuideOpen: boolean;
  runSetupOpen: boolean;
  setSnapshot: (snapshot: EngineSnapshot) => void;
  setDebugBarOpen: (open: boolean) => void;
  toggleDebugBar: () => void;
  toggleTelemetry: () => void;
  toggleGrayscale: () => void;
  setMockLatencyMs: (ms: number) => void;
  setMicGuideOpen: (open: boolean) => void;
  setRunSetupOpen: (open: boolean) => void;
  setByok: (config: Partial<ByokConfig>) => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  snapshot: INITIAL_ENGINE_SNAPSHOT,
  debugBarOpen: false,
  telemetryOpen: false,
  grayscale: false,
  mockLatencyMs: 600,
  byok: loadByokFromStorage(),
  micGuideOpen: false,
  runSetupOpen: false,
  setSnapshot: (snapshot) => set({ snapshot }),
  setDebugBarOpen: (open) => set({ debugBarOpen: open }),
  toggleDebugBar: () => set((state) => ({ debugBarOpen: !state.debugBarOpen })),
  toggleTelemetry: () =>
    set((state) => ({ telemetryOpen: !state.telemetryOpen })),
  toggleGrayscale: () => set((state) => ({ grayscale: !state.grayscale })),
  setMockLatencyMs: (ms) => set({ mockLatencyMs: ms }),
  setMicGuideOpen: (open) => set({ micGuideOpen: open }),
  setRunSetupOpen: (open) => set({ runSetupOpen: open }),
  setByok: (config) =>
    set((state) => {
      const next: ByokConfig = {
        apiKey:
          config.apiKey !== undefined ? config.apiKey.trim() : state.byok.apiKey,
        baseUrl:
          config.baseUrl !== undefined
            ? config.baseUrl.trim() || DEFAULT_BYOK_CONFIG.baseUrl
            : state.byok.baseUrl,
        sttModel:
          config.sttModel !== undefined
            ? config.sttModel.trim() || DEFAULT_BYOK_CONFIG.sttModel
            : state.byok.sttModel,
        llmModelFast:
          config.llmModelFast !== undefined
            ? config.llmModelFast.trim() || DEFAULT_BYOK_CONFIG.llmModelFast
            : state.byok.llmModelFast ?? DEFAULT_BYOK_CONFIG.llmModelFast,
        llmModelSmart:
          config.llmModelSmart !== undefined
            ? config.llmModelSmart.trim() || DEFAULT_BYOK_CONFIG.llmModelSmart
            : state.byok.llmModelSmart ?? DEFAULT_BYOK_CONFIG.llmModelSmart,
      };
      saveByokToStorage(next);
      return { byok: next };
    }),
}));
