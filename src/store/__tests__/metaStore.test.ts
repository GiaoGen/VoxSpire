import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RunResultPayload } from '@/game/core/types';
import {
  META_STORAGE_KEY,
  WEAPON_UPGRADE_COSTS,
  getNextWeaponUpgradeCost,
  getWeaponAtkMultiplier,
  getWeaponTierForLevel,
  useMetaStore,
} from '@/store/useMetaStore';

function createMockRunResult(
  overrides: Partial<RunResultPayload> = {}
): RunResultPayload {
  return {
    id: `run-${Math.random().toString(36).slice(2, 10)}`,
    finishedAt: '2026-12-27T07:00:00.000Z',
    mode: 'free',
    locale: 'zh-CN',
    heroId: 'acorn_knight',
    weaponLevel: 1,
    topicId: 'sweet_vs_salty_tofu',
    topicTitle: '甜豆花还是咸豆花？',
    victory: false,
    settledEarly: false,
    maxFloor: 3,
    maxLayerId: 'l3_canopy',
    maxLayerName: 'L3 · 树冠叶海',
    altitudeMeters: 420,
    durationSec: 185,
    kills: 28,
    defenseBreaks: 4,
    wowCount: 2,
    coinsEarned: 45,
    maxSingleUtteranceBullets: 9,
    avgNoveltyRatio: 0.72,
    ownedUpgrades: { echo_ricochet: 1 },
    wowHighlights: [],
    utterances: [{ id: 'u1', text: '甜豆花就像冬日清晨的一盏暖灯' }],
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('useMetaStore', () => {
  beforeEach(() => {
    useMetaStore.getState().resetAllSaveData();
    useMetaStore.setState({ hydrated: false });
  });

  afterEach(() => {
    if ('window' in globalThis) {
      delete (globalThis as Record<string, unknown>).window;
    }
  });

  it('maps weapon tiers and attack multipliers accurately across Lv.1–5', () => {
    expect(WEAPON_UPGRADE_COSTS).toEqual([0, 30, 70, 140, 240]);

    expect(getWeaponTierForLevel(1)).toBe(1);
    expect(getWeaponTierForLevel(2)).toBe(1);
    expect(getWeaponTierForLevel(3)).toBe(3);
    expect(getWeaponTierForLevel(4)).toBe(3);
    expect(getWeaponTierForLevel(5)).toBe(5);
    expect(getWeaponTierForLevel(9)).toBe(5);

    expect(getWeaponAtkMultiplier(1)).toBeCloseTo(1, 6);
    expect(getWeaponAtkMultiplier(2)).toBeCloseTo(1.12, 6);
    expect(getWeaponAtkMultiplier(3)).toBeCloseTo(Math.pow(1.12, 2), 6);
    expect(getWeaponAtkMultiplier(4)).toBeCloseTo(Math.pow(1.12, 3), 6);
    expect(getWeaponAtkMultiplier(5)).toBeCloseTo(Math.pow(1.12, 4), 6);
    expect(getWeaponAtkMultiplier(7)).toBeCloseTo(Math.pow(1.12, 4), 6);

    expect(getNextWeaponUpgradeCost(1)).toBe(30);
    expect(getNextWeaponUpgradeCost(2)).toBe(70);
    expect(getNextWeaponUpgradeCost(3)).toBe(140);
    expect(getNextWeaponUpgradeCost(4)).toBe(240);
    expect(getNextWeaponUpgradeCost(5)).toBeNull();
  });

  it('upgrades hero weapons with exact [30, 70, 140, 240] costs and enforces funds & Lv.5 cap', () => {
    // Insufficient coins initially
    const failLow = useMetaStore.getState().upgradeHeroWeapon('acorn_knight');
    expect(failLow).toEqual({ ok: false, newLevel: 1, spent: 0 });
    expect(useMetaStore.getState().weaponLevels.acorn_knight).toBe(1);

    // Seed exact coins for all 4 upgrades (30 + 70 + 140 + 240 = 480) + 10 spare
    useMetaStore.setState({ coins: 490 });

    expect(useMetaStore.getState().upgradeHeroWeapon('acorn_knight')).toEqual({
      ok: true,
      newLevel: 2,
      spent: 30,
    });
    expect(useMetaStore.getState().coins).toBe(460);

    expect(useMetaStore.getState().upgradeHeroWeapon('acorn_knight')).toEqual({
      ok: true,
      newLevel: 3,
      spent: 70,
    });
    expect(useMetaStore.getState().coins).toBe(390);

    expect(useMetaStore.getState().upgradeHeroWeapon('acorn_knight')).toEqual({
      ok: true,
      newLevel: 4,
      spent: 140,
    });
    expect(useMetaStore.getState().coins).toBe(250);

    expect(useMetaStore.getState().upgradeHeroWeapon('acorn_knight')).toEqual({
      ok: true,
      newLevel: 5,
      spent: 240,
    });
    expect(useMetaStore.getState().coins).toBe(10);
    expect(useMetaStore.getState().weaponLevels.acorn_knight).toBe(5);

    // Lv.5 max cap blocked even with plenty of coins
    useMetaStore.setState({ coins: 999 });
    expect(useMetaStore.getState().upgradeHeroWeapon('acorn_knight')).toEqual({
      ok: false,
      newLevel: 5,
      spent: 0,
    });
    expect(useMetaStore.getState().coins).toBe(999);
  });

  it('awards +20 tutorial coins only once and sets tutorialCompleted', () => {
    expect(useMetaStore.getState().tutorialCompleted).toBe(false);
    expect(useMetaStore.getState().coins).toBe(0);

    useMetaStore.getState().completeTutorial();
    expect(useMetaStore.getState().tutorialCompleted).toBe(true);
    expect(useMetaStore.getState().coins).toBe(20);

    // Calling again does not grant duplicate coins
    useMetaStore.getState().completeTutorial(20);
    expect(useMetaStore.getState().coins).toBe(20);

    // Resetting tutorial flag allows replay
    useMetaStore.getState().resetTutorialFlag();
    expect(useMetaStore.getState().tutorialCompleted).toBe(false);
  });

  it('records run results, caps runHistory at 20 newest-first, and updates bestAltitudeMeters', () => {
    for (let i = 1; i <= 25; i++) {
      useMetaStore.getState().recordRunResult(
        createMockRunResult({
          id: `run-${i}`,
          coinsEarned: 10,
          altitudeMeters: i === 12 ? 980 : i * 20,
        })
      );
    }

    const state = useMetaStore.getState();
    expect(state.coins).toBe(250);
    expect(state.bestAltitudeMeters).toBe(980);
    expect(state.runHistory).toHaveLength(20);
    expect(state.runHistory[0].id).toBe('run-25');
    expect(state.runHistory[19].id).toBe('run-6');
  });

  it('operates safely in Node/SSR environment where window and localStorage are undefined', () => {
    expect(typeof window).toBe('undefined');

    expect(() => {
      useMetaStore.getState().hydrate();
      useMetaStore.getState().setSelectedHero('firefly_weaver');
      useMetaStore.getState().completeTutorial();
      useMetaStore.getState().recordRunResult(createMockRunResult({ coinsEarned: 50, altitudeMeters: 640 }));
      useMetaStore.getState().upgradeHeroWeapon('firefly_weaver');
      useMetaStore.getState().updateSettings({
        locale: 'en-US',
        bgmVolume: 0.5,
        sfxVolume: 0.9,
        autoCastCards: true,
      });
    }).not.toThrow();

    const state = useMetaStore.getState();
    expect(state.hydrated).toBe(true);
    expect(state.selectedHeroId).toBe('firefly_weaver');
    expect(state.weaponLevels.firefly_weaver).toBe(2);
    expect(state.coins).toBe(40); // 20 tutorial + 50 run - 30 upgrade
    expect(state.bestAltitudeMeters).toBe(640);
    expect(state.settings.locale).toBe('en-US');
    expect(state.settings.autoCastCards).toBe(true);
  });

  it('persists and rehydrates via localStorage and syncs voxspire_byok_v1', () => {
    const storage = createMemoryStorage();
    (globalThis as Record<string, unknown>).window = { localStorage: storage };

    useMetaStore.getState().hydrate();
    useMetaStore.getState().completeTutorial(20);
    useMetaStore.getState().recordRunResult(
      createMockRunResult({ id: 'run-alpha', coinsEarned: 80, altitudeMeters: 750 })
    );
    useMetaStore.getState().upgradeHeroWeapon('feather_ranger');
    useMetaStore.getState().updateSettings({
      locale: 'en-US',
      bgmVolume: 0.4,
      byok: {
        apiKey: 'sk-test-key',
        baseUrl: 'https://api.siliconflow.com/v1',
        sttModel: 'FunAudioLLM/SenseVoiceSmall',
      },
    });

    expect(storage.getItem(META_STORAGE_KEY)).toBeTruthy();
    const syncedByok = JSON.parse(storage.getItem('voxspire_byok_v1') || '{}');
    expect(syncedByok.apiKey).toBe('sk-test-key');
    expect(syncedByok.baseUrl).toBe('https://api.siliconflow.com/v1');

    // Simulate reload by resetting in-memory store without clearing storage
    useMetaStore.setState({
      coins: 0,
      weaponLevels: { acorn_knight: 1, firefly_weaver: 1, feather_ranger: 1 },
      bestAltitudeMeters: 0,
      tutorialCompleted: false,
      runHistory: [],
      hydrated: false,
    });

    useMetaStore.getState().hydrate();
    const reloaded = useMetaStore.getState();
    expect(reloaded.hydrated).toBe(true);
    expect(reloaded.coins).toBe(70); // 20 + 80 - 30
    expect(reloaded.weaponLevels.feather_ranger).toBe(2);
    expect(reloaded.bestAltitudeMeters).toBe(750);
    expect(reloaded.tutorialCompleted).toBe(true);
    expect(reloaded.runHistory).toHaveLength(1);
    expect(reloaded.runHistory[0].id).toBe('run-alpha');
    expect(reloaded.settings.locale).toBe('en-US');
    expect(reloaded.settings.bgmVolume).toBe(0.4);
    expect(reloaded.settings.byok.apiKey).toBe('sk-test-key');
  });

  it('persists and rehydrates V1.4 leaderboard detail fields safely through localStorage', () => {
    const storage = createMemoryStorage();
    (globalThis as Record<string, unknown>).window = { localStorage: storage };

    useMetaStore.getState().hydrate();
    const guestId = useMetaStore.getState().guestId;
    useMetaStore.getState().submitLeaderboardEntry({
      entry: {
        id: 'run-v14-persist',
        boardKey: 'endless',
        guestId,
        userId: null,
        playerName: '漫游者',
        heroId: 'firefly_weaver',
        finalWeaponId: 'mage_firefly_lantern',
        heroLevel: 6,
        finalScore: 5200,
        realtimeScore: 4400,
        settlementBonus: 800,
        grade: 'S',
        kills: 64,
        maxFloor: 5,
        durationSec: 260,
        topQuote: '冰美式 → 熬夜 → 宇宙热寂',
        seedWord: '冰美式',
        adhdRoute: ['冰美式', '咖啡因', '熬夜', '宇宙热寂'],
        adhdMaxDrift: 92,
        adhdDomainsCount: 4,
        aiComment: '从一杯咖啡一路漂移到熵增定律，思维跨度惊人！',
        highlights: [{ text: '咖啡是把明天的清醒借给今晚', wowType: 'ANALOGY' }],
        createdAt: '2026-04-10T10:00:00.000Z',
      },
      victory: false,
    });

    useMetaStore.setState({ leaderboards: {}, hydrated: false });
    useMetaStore.getState().hydrate();
    const saved = useMetaStore.getState().leaderboards.endless?.[0];
    expect(saved).toBeDefined();
    expect(saved?.seedWord).toBe('冰美式');
    expect(saved?.adhdRoute).toEqual(['冰美式', '咖啡因', '熬夜', '宇宙热寂']);
    expect(saved?.adhdMaxDrift).toBe(92);
    expect(saved?.adhdDomainsCount).toBe(4);
    expect(saved?.highlights?.[0]).toEqual({
      text: '咖啡是把明天的清醒借给今晚',
      wowType: 'ANALOGY',
    });
  });
});
