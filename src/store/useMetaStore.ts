import { create } from 'zustand';
import type {
  CameraMotionMode,
  HeroId,
  RunResultPayload,
  WeaponTier,
} from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';
import type { ByokConfig } from '@/voice/types';

export const META_STORAGE_KEY = 'voxspire_meta_v1';
const LEGACY_BYOK_STORAGE_KEY = 'voxspire_byok_v1';
export const MAX_WEAPON_LEVEL = 5;
export const MAX_RUN_HISTORY = 20;

/**
 * Upgrade cost indexed by current weapon level (1..4) to reach Lv.2..5.
 * Index 0 is unused (0). Lv.5 is max.
 */
export const WEAPON_UPGRADE_COSTS = [0, 30, 70, 140, 240] as const;

export function getWeaponTierForLevel(level: number): WeaponTier {
  if (level >= 5) return 5;
  if (level >= 3) return 3;
  return 1;
}

export function getWeaponAtkMultiplier(level: number): number {
  return Math.pow(1.12, Math.max(0, Math.min(5, level) - 1));
}

export function getNextWeaponUpgradeCost(level: number): number | null {
  const normalized = Math.max(1, Math.floor(level));
  if (normalized >= MAX_WEAPON_LEVEL) return null;
  return WEAPON_UPGRADE_COSTS[normalized] ?? null;
}

export interface MetaSettings {
  locale: LocaleCode;
  bgmVolume: number;
  sfxVolume: number;
  autoCastCards: boolean;
  showDebugBar: boolean;
  cameraMotion: CameraMotionMode;
  byok: ByokConfig;
}

export interface PersistedMetaState {
  coins: number;
  weaponLevels: Record<HeroId, number>;
  bestAltitudeMeters: number;
  tutorialCompleted: boolean;
  runHistory: RunResultPayload[];
  selectedHeroId: HeroId;
  settings: MetaSettings;
}

export interface UpgradeWeaponResult {
  ok: boolean;
  newLevel: number;
  spent: number;
}

export interface MetaStoreState extends PersistedMetaState {
  hydrated: boolean;
  hydrate: () => void;
  setSelectedHero: (heroId: HeroId) => void;
  upgradeHeroWeapon: (heroId: HeroId) => UpgradeWeaponResult;
  completeTutorial: (bonusCoins?: number) => void;
  recordRunResult: (result: RunResultPayload) => void;
  updateSettings: (partial: Partial<MetaSettings>) => void;
  resetTutorialFlag: () => void;
  resetAllSaveData: () => void;
}

const VALID_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'acorn_knight',
  'firefly_weaver',
  'feather_ranger',
]);

const DEFAULT_BYOK: ByokConfig = {
  apiKey: '',
  baseUrl: 'https://api.siliconflow.cn/v1',
  sttModel: 'FunAudioLLM/SenseVoiceSmall',
  llmModelFast: 'Qwen/Qwen2.5-14B-Instruct',
  llmModelSmart: 'deepseek-ai/DeepSeek-V3',
};

export function createDefaultMetaSettings(): MetaSettings {
  return {
    locale: 'zh-CN',
    bgmVolume: 0.7,
    sfxVolume: 0.8,
    autoCastCards: false,
    showDebugBar: true,
    cameraMotion: 'standard',
    byok: { ...DEFAULT_BYOK },
  };
}

export function createDefaultPersistedMeta(): PersistedMetaState {
  return {
    coins: 0,
    weaponLevels: {
      acorn_knight: 1,
      firefly_weaver: 1,
      feather_ranger: 1,
    },
    bestAltitudeMeters: 0,
    tutorialCompleted: false,
    runHistory: [],
    selectedHeroId: 'acorn_knight',
    settings: createDefaultMetaSettings(),
  };
}

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampWeaponLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(value)));
}

function sanitizeByok(raw: unknown, fallback: ByokConfig): ByokConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Partial<ByokConfig>;
  return {
    apiKey:
      typeof obj.apiKey === 'string' ? obj.apiKey.trim() : fallback.apiKey,
    baseUrl:
      typeof obj.baseUrl === 'string' && obj.baseUrl.trim()
        ? obj.baseUrl.trim()
        : fallback.baseUrl,
    sttModel:
      typeof obj.sttModel === 'string' && obj.sttModel.trim()
        ? obj.sttModel.trim()
        : fallback.sttModel,
    llmModelFast:
      typeof obj.llmModelFast === 'string' && obj.llmModelFast.trim()
        ? obj.llmModelFast.trim()
        : fallback.llmModelFast ?? DEFAULT_BYOK.llmModelFast,
    llmModelSmart:
      typeof obj.llmModelSmart === 'string' && obj.llmModelSmart.trim()
        ? obj.llmModelSmart.trim()
        : fallback.llmModelSmart ?? DEFAULT_BYOK.llmModelSmart,
  };
}

function sanitizeHeroId(value: unknown): HeroId {
  if (typeof value === 'string' && VALID_HERO_IDS.has(value as HeroId)) {
    return value as HeroId;
  }
  return 'acorn_knight';
}

function sanitizeLocale(value: unknown): LocaleCode {
  return value === 'en-US' ? 'en-US' : 'zh-CN';
}

function sanitizeCameraMotion(value: unknown): CameraMotionMode {
  if (value === 'gentle' || value === 'off') return value;
  return 'standard';
}

function readLegacyByok(storage: Storage): ByokConfig | null {
  try {
    const raw = storage.getItem(LEGACY_BYOK_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeByok(parsed, DEFAULT_BYOK);
  } catch {
    return null;
  }
}

function syncLegacyByok(storage: Storage | null, byok: ByokConfig): void {
  if (!storage) return;
  try {
    storage.setItem(LEGACY_BYOK_STORAGE_KEY, JSON.stringify(byok));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function persistMeta(state: PersistedMetaState): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const payload: PersistedMetaState = {
      coins: state.coins,
      weaponLevels: { ...state.weaponLevels },
      bestAltitudeMeters: state.bestAltitudeMeters,
      tutorialCompleted: state.tutorialCompleted,
      runHistory: state.runHistory.slice(0, MAX_RUN_HISTORY),
      selectedHeroId: state.selectedHeroId,
      settings: {
        ...state.settings,
        byok: { ...state.settings.byok },
      },
    };
    storage.setItem(META_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  syncLegacyByok(storage, state.settings.byok);
}

function loadPersistedMeta(): PersistedMetaState {
  const defaults = createDefaultPersistedMeta();
  const storage = getSafeStorage();
  if (!storage) return defaults;

  const legacyByok = readLegacyByok(storage);

  try {
    const raw = storage.getItem(META_STORAGE_KEY);
    if (!raw) {
      if (legacyByok) {
        return {
          ...defaults,
          settings: {
            ...defaults.settings,
            byok: legacyByok,
          },
        };
      }
      return defaults;
    }

    const parsed = JSON.parse(raw) as Partial<PersistedMetaState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return defaults;
    }

    const rawLevels =
      parsed.weaponLevels && typeof parsed.weaponLevels === 'object'
        ? (parsed.weaponLevels as Partial<Record<HeroId, unknown>>)
        : {};

    const rawSettings =
      parsed.settings && typeof parsed.settings === 'object'
        ? (parsed.settings as Partial<MetaSettings>)
        : {};

    const byokFallback = legacyByok ?? defaults.settings.byok;
    const sanitizedByok = sanitizeByok(rawSettings.byok, byokFallback);
    if (!sanitizedByok.apiKey && legacyByok?.apiKey) {
      sanitizedByok.apiKey = legacyByok.apiKey;
    }

    const history = Array.isArray(parsed.runHistory)
      ? (parsed.runHistory.filter(
          (item): item is RunResultPayload =>
            Boolean(item) && typeof item === 'object'
        ) as RunResultPayload[]).slice(0, MAX_RUN_HISTORY)
      : [];

    const coins =
      typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)
        ? Math.max(0, Math.floor(parsed.coins))
        : defaults.coins;

    const bestAltitudeMeters =
      typeof parsed.bestAltitudeMeters === 'number' &&
      Number.isFinite(parsed.bestAltitudeMeters)
        ? Math.max(0, Math.floor(parsed.bestAltitudeMeters))
        : defaults.bestAltitudeMeters;

    return {
      coins,
      weaponLevels: {
        acorn_knight: clampWeaponLevel(rawLevels.acorn_knight),
        firefly_weaver: clampWeaponLevel(rawLevels.firefly_weaver),
        feather_ranger: clampWeaponLevel(rawLevels.feather_ranger),
      },
      bestAltitudeMeters,
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      runHistory: history,
      selectedHeroId: sanitizeHeroId(parsed.selectedHeroId),
      settings: {
        locale: sanitizeLocale(rawSettings.locale),
        bgmVolume: clampVolume(rawSettings.bgmVolume, defaults.settings.bgmVolume),
        sfxVolume: clampVolume(rawSettings.sfxVolume, defaults.settings.sfxVolume),
        autoCastCards:
          typeof rawSettings.autoCastCards === 'boolean'
            ? rawSettings.autoCastCards
            : defaults.settings.autoCastCards,
        showDebugBar:
          typeof rawSettings.showDebugBar === 'boolean'
            ? rawSettings.showDebugBar
            : defaults.settings.showDebugBar,
        cameraMotion: sanitizeCameraMotion(rawSettings.cameraMotion),
        byok: sanitizedByok,
      },
    };
  } catch {
    return defaults;
  }
}

function extractPersisted(state: MetaStoreState): PersistedMetaState {
  return {
    coins: state.coins,
    weaponLevels: state.weaponLevels,
    bestAltitudeMeters: state.bestAltitudeMeters,
    tutorialCompleted: state.tutorialCompleted,
    runHistory: state.runHistory,
    selectedHeroId: state.selectedHeroId,
    settings: state.settings,
  };
}

export const useMetaStore = create<MetaStoreState>((set, get) => ({
  ...createDefaultPersistedMeta(),
  hydrated: false,

  hydrate: () => {
    const loaded = loadPersistedMeta();
    set({
      ...loaded,
      hydrated: true,
    });
    const storage = getSafeStorage();
    syncLegacyByok(storage, loaded.settings.byok);
  },

  setSelectedHero: (heroId) => {
    const valid = sanitizeHeroId(heroId);
    set((state) => {
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        selectedHeroId: valid,
      };
      persistMeta(next);
      return next;
    });
  },

  upgradeHeroWeapon: (heroId) => {
    const state = get();
    const curLevel = clampWeaponLevel(state.weaponLevels[heroId] ?? 1);
    const cost = getNextWeaponUpgradeCost(curLevel);
    if (cost === null || state.coins < cost) {
      return { ok: false, newLevel: curLevel, spent: 0 };
    }

    const newLevel = curLevel + 1;
    const next: PersistedMetaState = {
      ...extractPersisted(state),
      coins: state.coins - cost,
      weaponLevels: {
        ...state.weaponLevels,
        [heroId]: newLevel,
      },
    };
    set(next);
    persistMeta(next);
    return { ok: true, newLevel, spent: cost };
  },

  completeTutorial: (bonusCoins = 20) => {
    set((state) => {
      const bonus =
        !state.tutorialCompleted && Number.isFinite(bonusCoins)
          ? Math.max(0, Math.floor(bonusCoins))
          : 0;
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        coins: state.coins + bonus,
        tutorialCompleted: true,
      };
      persistMeta(next);
      return next;
    });
  },

  recordRunResult: (result) => {
    set((state) => {
      const earned = Number.isFinite(result.coinsEarned)
        ? Math.max(0, Math.floor(result.coinsEarned))
        : 0;
      const alt = Number.isFinite(result.altitudeMeters)
        ? Math.max(0, Math.floor(result.altitudeMeters))
        : 0;
      const nextHistory = [result, ...state.runHistory].slice(
        0,
        MAX_RUN_HISTORY
      );
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        coins: state.coins + earned,
        bestAltitudeMeters: Math.max(state.bestAltitudeMeters, alt),
        runHistory: nextHistory,
      };
      persistMeta(next);
      return next;
    });
  },

  updateSettings: (partial) => {
    set((state) => {
      const cur = state.settings;
      const nextByok =
        partial.byok !== undefined
          ? sanitizeByok({ ...cur.byok, ...partial.byok }, cur.byok)
          : cur.byok;
      const nextSettings: MetaSettings = {
        locale:
          partial.locale !== undefined
            ? sanitizeLocale(partial.locale)
            : cur.locale,
        bgmVolume:
          partial.bgmVolume !== undefined
            ? clampVolume(partial.bgmVolume, cur.bgmVolume)
            : cur.bgmVolume,
        sfxVolume:
          partial.sfxVolume !== undefined
            ? clampVolume(partial.sfxVolume, cur.sfxVolume)
            : cur.sfxVolume,
        autoCastCards:
          typeof partial.autoCastCards === 'boolean'
            ? partial.autoCastCards
            : cur.autoCastCards,
        showDebugBar:
          typeof partial.showDebugBar === 'boolean'
            ? partial.showDebugBar
            : cur.showDebugBar,
        cameraMotion:
          partial.cameraMotion !== undefined
            ? sanitizeCameraMotion(partial.cameraMotion)
            : cur.cameraMotion,
        byok: nextByok,
      };

      const next: PersistedMetaState = {
        ...extractPersisted(state),
        settings: nextSettings,
      };
      persistMeta(next);
      return next;
    });
  },

  resetTutorialFlag: () => {
    set((state) => {
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        tutorialCompleted: false,
      };
      persistMeta(next);
      return next;
    });
  },

  resetAllSaveData: () => {
    const defaults = createDefaultPersistedMeta();
    set((state) => ({
      ...defaults,
      hydrated: state.hydrated,
    }));
    const storage = getSafeStorage();
    if (storage) {
      try {
        storage.removeItem(META_STORAGE_KEY);
        storage.removeItem(LEGACY_BYOK_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  },
}));
