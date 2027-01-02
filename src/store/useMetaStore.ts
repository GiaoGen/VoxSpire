import { create } from 'zustand';
import {
  DEFAULT_PLAYER_NAME_EN,
  DEFAULT_PLAYER_NAME_ZH,
  MAX_LEADERBOARD_ENTRIES,
  computeRankInEntries,
  getDefaultPlayerName,
  mergeLeaderboardEntries,
  sanitizeLeaderboardDetail,
  sanitizePlayerName,
  sanitizeTopQuote,
  sortLeaderboardEntries,
} from '@/config/leaderboard';
import { computeMetaCoinsReward } from '@/config/progression';
import { DEFAULT_MAP_ID } from '@/config/layers';
import type {
  CameraMotionMode,
  DifficultyId,
  HeroId,
  LeaderboardEntry,
  RunResultPayload,
  WeaponTier,
} from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';
import type { ByokConfig } from '@/voice/types';

export const META_STORAGE_KEY = 'voxspire_meta_v2';
export const LEGACY_META_STORAGE_KEY = 'voxspire_meta_v1';
const LEGACY_BYOK_STORAGE_KEY = 'voxspire_byok_v1';
export const MAX_WEAPON_LEVEL = 5;
export const MAX_RUN_HISTORY = 20;
const MAX_RECORDED_RUN_IDS = 40;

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
  autoBuyEquipment: boolean;
  preferMic: boolean;
  showDebugBar: boolean;
  cameraMotion: CameraMotionMode;
  byok: ByokConfig;
}

export interface PersistedMetaState {
  guestId: string;
  playerName: string;
  coins: number;
  weaponLevels: Record<HeroId, number>;
  bestAltitudeMeters: number;
  bestScore: number;
  tutorialCompleted: boolean;
  runHistory: RunResultPayload[];
  leaderboards: Record<string, LeaderboardEntry[]>;
  recordedFinalScoreRunIds: string[];
  selectedHeroId: HeroId;
  selectedMapId: string;
  selectedDifficulty: DifficultyId;
  settings: MetaSettings;
}

export interface UpgradeWeaponResult {
  ok: boolean;
  newLevel: number;
  spent: number;
}

export interface SubmitLeaderboardOutcome {
  rank: number;
  isNewRecord: boolean;
  metaCoinsAwarded: number;
  alreadyRecorded: boolean;
}

export interface MetaStoreState extends PersistedMetaState {
  hydrated: boolean;
  hydrate: () => void;
  setSelectedHero: (heroId: HeroId) => void;
  setSelectedMap: (mapId: string) => void;
  setSelectedDifficulty: (difficulty: DifficultyId) => void;
  setPlayerName: (name: string) => string;
  upgradeHeroWeapon: (heroId: HeroId) => UpgradeWeaponResult;
  completeTutorial: (bonusCoins?: number) => void;
  recordRunResult: (result: RunResultPayload) => void;
  submitLeaderboardEntry: (params: {
    entry: LeaderboardEntry;
    victory: boolean;
  }) => SubmitLeaderboardOutcome;
  updateSettings: (partial: Partial<MetaSettings>) => void;
  resetTutorialFlag: () => void;
  resetAllSaveData: () => void;
}

const VALID_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'acorn_knight',
  'firefly_weaver',
  'feather_ranger',
]);

const VALID_GRADES: ReadonlySet<LeaderboardEntry['grade']> = new Set([
  'S',
  'A',
  'B',
  'C',
]);

const DEFAULT_BYOK: ByokConfig = {
  apiKey: '',
  baseUrl: 'https://api.siliconflow.cn/v1',
  sttModel: 'FunAudioLLM/SenseVoiceSmall',
  llmModelFast: 'Qwen/Qwen2.5-14B-Instruct',
  llmModelSmart: 'deepseek-ai/DeepSeek-V3',
};

export function generateGuestId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 10);
  return `guest-${Date.now().toString(36)}-${randA}${randB}`;
}

export function createDefaultMetaSettings(
  localeOverride: LocaleCode = 'en-US'
): MetaSettings {
  return {
    locale: localeOverride,
    bgmVolume: 0.7,
    sfxVolume: 0.8,
    autoCastCards: true,
    autoBuyEquipment: true,
    preferMic: false,
    showDebugBar: false,
    cameraMotion: 'standard',
    byok: { ...DEFAULT_BYOK },
  };
}

export function createDefaultPersistedMeta(
  guestId?: string
): PersistedMetaState {
  const settings = createDefaultMetaSettings();
  return {
    guestId: guestId || generateGuestId(),
    playerName: getDefaultPlayerName(settings.locale),
    coins: 0,
    weaponLevels: {
      acorn_knight: 1,
      firefly_weaver: 1,
      feather_ranger: 1,
    },
    bestAltitudeMeters: 0,
    bestScore: 0,
    tutorialCompleted: false,
    runHistory: [],
    leaderboards: {},
    recordedFinalScoreRunIds: [],
    selectedHeroId: 'acorn_knight',
    selectedMapId: DEFAULT_MAP_ID,
    selectedDifficulty: 'standard',
    settings,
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

function sanitizeLocale(value: unknown, fallback?: LocaleCode): LocaleCode {
  if (value === 'zh-CN') return 'zh-CN';
  if (value === 'en-US') return 'en-US';
  return fallback ?? 'en-US';
}

function sanitizeCameraMotion(value: unknown): CameraMotionMode {
  if (value === 'gentle' || value === 'off') return value;
  return 'standard';
}

function sanitizeDifficulty(value: unknown): DifficultyId {
  if (value === 'chill' || value === 'hyper') return value;
  return 'standard';
}

const VALID_BIOME_MAP_IDS: ReadonlySet<string> = new Set([
  'thorn_hive',
  'spore_cavern',
  'cloudtop_aerie',
]);

const LEGACY_MAP_ID_REDIRECT: Readonly<Record<string, string>> = {
  l3_canopy: 'thorn_hive',
  l2_trunk: 'thorn_hive',
  l1_roots: 'spore_cavern',
  l4_cloud: 'cloudtop_aerie',
  l5_dusk: 'cloudtop_aerie',
  l5_night: 'cloudtop_aerie',
  l5_aurora: 'cloudtop_aerie',
};

function sanitizeMapId(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (VALID_BIOME_MAP_IDS.has(trimmed)) {
      return trimmed;
    }
    const mapped = LEGACY_MAP_ID_REDIRECT[trimmed];
    if (mapped) return mapped;
    if (trimmed.startsWith('l5_')) return 'cloudtop_aerie';
  }
  return DEFAULT_MAP_ID;
}

function sanitizeLeaderboardEntry(
  raw: unknown,
  fallbackBoardKey: string,
  fallbackGuestId: string
): LeaderboardEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<LeaderboardEntry>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  if (!id) return null;

  const grade: LeaderboardEntry['grade'] =
    typeof obj.grade === 'string' &&
    VALID_GRADES.has(obj.grade as LeaderboardEntry['grade'])
      ? (obj.grade as LeaderboardEntry['grade'])
      : 'C';

  const boardKey =
    typeof obj.boardKey === 'string' && obj.boardKey.trim()
      ? obj.boardKey.trim()
      : fallbackBoardKey;
  const detail = sanitizeLeaderboardDetail(obj, boardKey);

  return {
    id,
    boardKey,
    guestId:
      typeof obj.guestId === 'string' && obj.guestId.trim()
        ? obj.guestId.trim()
        : fallbackGuestId,
    userId: typeof obj.userId === 'string' && obj.userId ? obj.userId : null,
    playerName: sanitizePlayerName(obj.playerName),
    heroId: sanitizeHeroId(obj.heroId),
    finalWeaponId:
      typeof obj.finalWeaponId === 'string' && obj.finalWeaponId.trim()
        ? obj.finalWeaponId.trim()
        : 'knight_acorn_blade',
    heroLevel: Math.max(1, Math.floor(Number(obj.heroLevel) || 1)),
    finalScore: Math.max(0, Math.floor(Number(obj.finalScore) || 0)),
    realtimeScore: Math.max(0, Math.floor(Number(obj.realtimeScore) || 0)),
    settlementBonus: Math.max(0, Math.floor(Number(obj.settlementBonus) || 0)),
    grade,
    kills: Math.max(0, Math.floor(Number(obj.kills) || 0)),
    maxFloor: Math.max(1, Math.floor(Number(obj.maxFloor) || 1)),
    durationSec: Math.max(0, Math.floor(Number(obj.durationSec) || 0)),
    topQuote: sanitizeTopQuote(obj.topQuote),
    ...detail,
    createdAt:
      typeof obj.createdAt === 'string' && obj.createdAt
        ? obj.createdAt
        : new Date().toISOString(),
  };
}

function sanitizeLeaderboards(
  raw: unknown,
  fallbackGuestId: string
): Record<string, LeaderboardEntry[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, LeaderboardEntry[]> = {};
  for (const [boardKey, list] of Object.entries(
    raw as Record<string, unknown>
  )) {
    if (!Array.isArray(list)) continue;
    const valid: LeaderboardEntry[] = [];
    for (const item of list) {
      const sanitized = sanitizeLeaderboardEntry(
        item,
        boardKey,
        fallbackGuestId
      );
      if (sanitized) valid.push(sanitized);
    }
    if (valid.length > 0) {
      out[boardKey] = sortLeaderboardEntries(valid).slice(
        0,
        MAX_LEADERBOARD_ENTRIES
      );
    }
  }
  return out;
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
      guestId: state.guestId,
      playerName: sanitizePlayerName(state.playerName, state.settings.locale),
      coins: state.coins,
      weaponLevels: { ...state.weaponLevels },
      bestAltitudeMeters: state.bestAltitudeMeters,
      bestScore: state.bestScore,
      tutorialCompleted: state.tutorialCompleted,
      runHistory: state.runHistory.slice(0, MAX_RUN_HISTORY),
      leaderboards: state.leaderboards,
      recordedFinalScoreRunIds: state.recordedFinalScoreRunIds.slice(
        0,
        MAX_RECORDED_RUN_IDS
      ),
      selectedHeroId: state.selectedHeroId,
      selectedMapId: state.selectedMapId,
      selectedDifficulty: state.selectedDifficulty,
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
    const v2Raw = storage.getItem(META_STORAGE_KEY);
    const v1Raw = !v2Raw ? storage.getItem(LEGACY_META_STORAGE_KEY) : null;
    const raw = v2Raw ?? v1Raw;
    const migratedFromV1 = !v2Raw && Boolean(v1Raw);

    if (!raw) {
      const fresh: PersistedMetaState = legacyByok
        ? {
            ...defaults,
            settings: {
              ...defaults.settings,
              byok: legacyByok,
            },
          }
        : defaults;
      persistMeta(fresh);
      return fresh;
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

    const guestId =
      typeof parsed.guestId === 'string' && parsed.guestId.trim().length >= 4
        ? parsed.guestId.trim()
        : defaults.guestId;

    const loadedLocale = sanitizeLocale(
      rawSettings.locale,
      defaults.settings.locale
    );
    const playerName = sanitizePlayerName(parsed.playerName, loadedLocale);
    const leaderboards = sanitizeLeaderboards(parsed.leaderboards, guestId);

    const maxLbScore = Object.values(leaderboards).reduce((best, bucket) => {
      const top = bucket[0]?.finalScore ?? 0;
      return Math.max(best, top);
    }, 0);
    const maxHistoryScore = history.reduce(
      (best, item) => Math.max(best, Math.floor(item.realtimeScore ?? 0)),
      0
    );
    const bestScore = Math.max(
      typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore)
        ? Math.max(0, Math.floor(parsed.bestScore))
        : 0,
      maxLbScore,
      maxHistoryScore
    );

    const recordedFinalScoreRunIds = Array.isArray(
      parsed.recordedFinalScoreRunIds
    )
      ? parsed.recordedFinalScoreRunIds
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .slice(0, MAX_RECORDED_RUN_IDS)
      : [];

    const loaded: PersistedMetaState = {
      guestId,
      playerName,
      coins,
      weaponLevels: {
        acorn_knight: clampWeaponLevel(rawLevels.acorn_knight),
        firefly_weaver: clampWeaponLevel(rawLevels.firefly_weaver),
        feather_ranger: clampWeaponLevel(rawLevels.feather_ranger),
      },
      bestAltitudeMeters,
      bestScore,
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      runHistory: history,
      leaderboards,
      recordedFinalScoreRunIds,
      selectedHeroId: sanitizeHeroId(parsed.selectedHeroId),
      selectedMapId: sanitizeMapId(parsed.selectedMapId),
      selectedDifficulty: sanitizeDifficulty(parsed.selectedDifficulty),
      settings: {
        locale: loadedLocale,
        bgmVolume: clampVolume(rawSettings.bgmVolume, defaults.settings.bgmVolume),
        sfxVolume: clampVolume(rawSettings.sfxVolume, defaults.settings.sfxVolume),
        autoCastCards:
          typeof rawSettings.autoCastCards === 'boolean'
            ? rawSettings.autoCastCards
            : defaults.settings.autoCastCards,
        autoBuyEquipment:
          typeof rawSettings.autoBuyEquipment === 'boolean'
            ? rawSettings.autoBuyEquipment
            : defaults.settings.autoBuyEquipment,
        preferMic:
          typeof rawSettings.preferMic === 'boolean'
            ? rawSettings.preferMic
            : defaults.settings.preferMic,
        showDebugBar:
          migratedFromV1
            ? false
            : typeof rawSettings.showDebugBar === 'boolean'
              ? rawSettings.showDebugBar
              : defaults.settings.showDebugBar,
        cameraMotion: sanitizeCameraMotion(rawSettings.cameraMotion),
        byok: sanitizedByok,
      },
    };

    // Persist migrated V1 -> V2 data immediately so guestId & v2 key are durable
    if (migratedFromV1 || !parsed.guestId) {
      persistMeta(loaded);
    }

    return loaded;
  } catch {
    return defaults;
  }
}

function extractPersisted(state: MetaStoreState): PersistedMetaState {
  return {
    guestId: state.guestId,
    playerName: state.playerName,
    coins: state.coins,
    weaponLevels: state.weaponLevels,
    bestAltitudeMeters: state.bestAltitudeMeters,
    bestScore: state.bestScore,
    tutorialCompleted: state.tutorialCompleted,
    runHistory: state.runHistory,
    leaderboards: state.leaderboards,
    recordedFinalScoreRunIds: state.recordedFinalScoreRunIds,
    selectedHeroId: state.selectedHeroId,
    selectedMapId: state.selectedMapId,
    selectedDifficulty: state.selectedDifficulty,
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

  setSelectedMap: (mapId) => {
    const valid = sanitizeMapId(mapId);
    set((state) => {
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        selectedMapId: valid,
      };
      persistMeta(next);
      return next;
    });
  },

  setSelectedDifficulty: (difficulty) => {
    const valid = sanitizeDifficulty(difficulty);
    set((state) => {
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        selectedDifficulty: valid,
      };
      persistMeta(next);
      return next;
    });
  },

  setPlayerName: (name) => {
    const clean = sanitizePlayerName(name, get().settings.locale);
    set((state) => {
      const nextLeaderboards: Record<string, LeaderboardEntry[]> = {};
      for (const [key, entries] of Object.entries(state.leaderboards)) {
        nextLeaderboards[key] = entries.map((e) =>
          e.guestId === state.guestId ? { ...e, playerName: clean } : e
        );
      }
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        playerName: clean,
        leaderboards: nextLeaderboards,
      };
      persistMeta(next);
      return next;
    });
    return clean;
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
      const rtScore = Number.isFinite(result.realtimeScore ?? 0)
        ? Math.max(0, Math.floor(result.realtimeScore ?? 0))
        : 0;
      const nextHistory = [result, ...state.runHistory].slice(
        0,
        MAX_RUN_HISTORY
      );
      const next: PersistedMetaState = {
        ...extractPersisted(state),
        coins: state.coins + earned,
        bestAltitudeMeters: Math.max(state.bestAltitudeMeters, alt),
        bestScore: Math.max(state.bestScore, rtScore),
        runHistory: nextHistory,
      };
      persistMeta(next);
      return next;
    });
  },

  submitLeaderboardEntry: ({ entry, victory }) => {
    const state = get();
    const detail = sanitizeLeaderboardDetail(entry, entry.boardKey);
    const normalizedEntry: LeaderboardEntry = {
      id: entry.id,
      boardKey: entry.boardKey,
      guestId: entry.guestId || state.guestId,
      userId: entry.userId ?? null,
      playerName: sanitizePlayerName(entry.playerName || state.playerName),
      heroId: sanitizeHeroId(entry.heroId),
      finalWeaponId: entry.finalWeaponId || 'knight_acorn_blade',
      heroLevel: Math.max(1, Math.floor(entry.heroLevel || 1)),
      finalScore: Math.max(0, Math.floor(entry.finalScore)),
      realtimeScore: Math.max(0, Math.floor(entry.realtimeScore)),
      settlementBonus: Math.max(0, Math.floor(entry.settlementBonus)),
      grade: VALID_GRADES.has(entry.grade) ? entry.grade : 'C',
      kills: Math.max(0, Math.floor(entry.kills || 0)),
      maxFloor: Math.max(1, Math.floor(entry.maxFloor || 1)),
      durationSec: Math.max(0, Math.floor(entry.durationSec || 0)),
      topQuote: sanitizeTopQuote(entry.topQuote),
      ...detail,
      createdAt: entry.createdAt || new Date().toISOString(),
    };

    const boardKey = normalizedEntry.boardKey;
    const prevBucket = state.leaderboards[boardKey] ?? [];
    const prevTopScore = prevBucket[0]?.finalScore ?? 0;
    const alreadyRecorded = state.recordedFinalScoreRunIds.includes(
      normalizedEntry.id
    );

    const nextBucket = mergeLeaderboardEntries(
      [normalizedEntry],
      prevBucket,
      MAX_LEADERBOARD_ENTRIES
    );
    const rank = computeRankInEntries(nextBucket, normalizedEntry.id);
    const isNewRecord =
      !alreadyRecorded &&
      rank === 1 &&
      normalizedEntry.finalScore > 0 &&
      (prevBucket.length === 0 || normalizedEntry.finalScore > prevTopScore);

    const metaCoinsAwarded = alreadyRecorded
      ? 0
      : computeMetaCoinsReward(normalizedEntry.finalScore, victory);

    const nextRecordedIds = alreadyRecorded
      ? state.recordedFinalScoreRunIds
      : [normalizedEntry.id, ...state.recordedFinalScoreRunIds].slice(
          0,
          MAX_RECORDED_RUN_IDS
        );

    const next: PersistedMetaState = {
      ...extractPersisted(state),
      coins: state.coins + metaCoinsAwarded,
      bestScore: Math.max(state.bestScore, normalizedEntry.finalScore),
      leaderboards: {
        ...state.leaderboards,
        [boardKey]: nextBucket,
      },
      recordedFinalScoreRunIds: nextRecordedIds,
    };

    set(next);
    persistMeta(next);
    return {
      rank,
      isNewRecord,
      metaCoinsAwarded,
      alreadyRecorded,
    };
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
        autoBuyEquipment:
          typeof partial.autoBuyEquipment === 'boolean'
            ? partial.autoBuyEquipment
            : cur.autoBuyEquipment,
        preferMic:
          typeof partial.preferMic === 'boolean'
            ? partial.preferMic
            : cur.preferMic,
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

      const isDefaultCallsign =
        !state.playerName.trim() ||
        state.playerName === DEFAULT_PLAYER_NAME_EN ||
        state.playerName === DEFAULT_PLAYER_NAME_ZH;
      const nextPlayerName =
        partial.locale !== undefined && isDefaultCallsign
          ? getDefaultPlayerName(nextSettings.locale)
          : state.playerName;

      const next: PersistedMetaState = {
        ...extractPersisted(state),
        playerName: nextPlayerName,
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
        storage.removeItem(LEGACY_META_STORAGE_KEY);
        storage.removeItem(LEGACY_BYOK_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  },
}));
