import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_TOPIC_BOARD_KEY,
  ENDLESS_BOARD_KEY,
  MAX_LEADERBOARD_ENTRIES,
  getBoardKeyForRun,
  isValidBoardKey,
  mergeLeaderboardEntries,
  sanitizePlayerName,
} from '@/config/leaderboard';
import type { LeaderboardEntry } from '@/game/core/types';
import {
  NoopLocalLeaderboardRepo,
  SupabaseRestLeaderboardRepo,
  getLeaderboardRepository,
} from '@/server/leaderboardRepo';
import {
  LEGACY_META_STORAGE_KEY,
  META_STORAGE_KEY,
  useMetaStore,
} from '@/store/useMetaStore';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeEntry(overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry {
  return {
    id: overrides.id ?? 'run-test-1',
    boardKey: overrides.boardKey ?? ENDLESS_BOARD_KEY,
    guestId: overrides.guestId ?? 'guest-abc-123',
    userId: null,
    playerName: overrides.playerName ?? '林间旅人',
    heroId: overrides.heroId ?? 'acorn_knight',
    finalWeaponId: overrides.finalWeaponId ?? 'knight_thunder_halberd',
    heroLevel: overrides.heroLevel ?? 5,
    finalScore: overrides.finalScore ?? 2400,
    realtimeScore: overrides.realtimeScore ?? 1900,
    settlementBonus: overrides.settlementBonus ?? 500,
    grade: overrides.grade ?? 'A',
    kills: overrides.kills ?? 42,
    maxFloor: overrides.maxFloor ?? 3,
    durationSec: overrides.durationSec ?? 210,
    topQuote: overrides.topQuote ?? '像闪电劈开乌云一样讲清论点',
    createdAt: overrides.createdAt ?? '2026-04-01T10:00:00.000Z',
  };
}

describe('V1.1 Leaderboard Config, Repo & MetaStore V2', () => {
  beforeEach(() => {
    const memStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: memStorage });
    useMetaStore.getState().resetAllSaveData();
    useMetaStore.setState({ hydrated: false });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps Endless, built-in Topic, and custom Topic runs to distinct board keys', () => {
    expect(getBoardKeyForRun('free', 'sweet_vs_salty_tofu')).toBe(
      ENDLESS_BOARD_KEY
    );
    expect(getBoardKeyForRun('topic', 'sweet_vs_salty_tofu')).toBe(
      'topic:sweet_vs_salty_tofu'
    );
    expect(getBoardKeyForRun('topic', 'pineapple_on_pizza')).toBe(
      'topic:pineapple_on_pizza'
    );
    expect(getBoardKeyForRun('topic', 'my_custom_debate')).toBe(
      CUSTOM_TOPIC_BOARD_KEY
    );
    expect(isValidBoardKey('endless')).toBe(true);
    expect(isValidBoardKey('topic:work_from_home')).toBe(true);
    expect(isValidBoardKey('invalid key!')).toBe(false);
  });

  it('defaults to NoopLocalLeaderboardRepo when cloud env vars are unset', async () => {
    const repo = getLeaderboardRepository({});
    expect(repo).toBeInstanceOf(NoopLocalLeaderboardRepo);
    expect(repo.storageMode).toBe('local');
    expect(await repo.getTopEntries('endless', 20)).toEqual([]);
    const submitted = await repo.submitEntry(makeEntry());
    expect(submitted.rank).toBe(0);
    expect(await repo.claimGuestEntries('guest-1', 'user-1')).toBe(0);
  });

  it('activates SupabaseRestLeaderboardRepo when SUPABASE_URL + service key are present', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'run-cloud-1',
              board_key: 'endless',
              guest_id: 'guest-cloud',
              user_id: null,
              player_name: '云端剑客',
              hero_id: 'acorn_knight',
              final_weapon_id: 'knight_dragon_greatsword',
              hero_level: 12,
              final_score: 9800,
              realtime_score: 8600,
              settlement_bonus: 1200,
              grade: 'S',
              kills: 150,
              max_floor: 7,
              duration_sec: 480,
              top_quote: '逻辑是树根，表达是阳光',
              created_at: '2026-04-02T00:00:00.000Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (init?.method === 'POST') {
        return new Response(init.body ? `[${String(init.body)}]` : '[]', {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (init?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'content-range': '0-0/2' },
        });
      }
      return new Response('[]', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const repo = getLeaderboardRepository({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-secret-key',
    });
    expect(repo).toBeInstanceOf(SupabaseRestLeaderboardRepo);
    expect(repo.storageMode).toBe('postgres');

    const top = await repo.getTopEntries('endless', 20);
    expect(top).toHaveLength(1);
    expect(top[0].playerName).toBe('云端剑客');
    expect(top[0].finalScore).toBe(9800);

    const submitted = await repo.submitEntry(makeEntry({ id: 'run-cloud-2', finalScore: 5000 }));
    expect(submitted.rank).toBe(3); // 2 higher entries -> rank #3
  });

  it('migrates legacy voxspire_meta_v1 saves cleanly into voxspire_meta_v2 with guestId & showDebugBar=false', () => {
    window.localStorage.setItem(
      LEGACY_META_STORAGE_KEY,
      JSON.stringify({
        coins: 185,
        weaponLevels: {
          acorn_knight: 3,
          firefly_weaver: 2,
          feather_ranger: 1,
        },
        bestAltitudeMeters: 420,
        tutorialCompleted: true,
        selectedHeroId: 'firefly_weaver',
        settings: {
          locale: 'en-US',
          bgmVolume: 0.5,
          sfxVolume: 0.6,
          showDebugBar: true,
          cameraMotion: 'gentle',
        },
      })
    );

    useMetaStore.getState().hydrate();
    const state = useMetaStore.getState();

    expect(state.hydrated).toBe(true);
    expect(state.coins).toBe(185);
    expect(state.weaponLevels.acorn_knight).toBe(3);
    expect(state.selectedHeroId).toBe('firefly_weaver');
    expect(state.tutorialCompleted).toBe(true);
    expect(state.settings.locale).toBe('en-US');
    expect(state.settings.showDebugBar).toBe(false);
    expect(state.settings.cameraMotion).toBe('gentle');
    expect(state.guestId.length).toBeGreaterThanOrEqual(8);
    expect(window.localStorage.getItem(META_STORAGE_KEY)).toBeTruthy();
  });

  it('keeps Top 20 sorted per board, deduplicates coin rewards, and propagates playerName updates', () => {
    useMetaStore.getState().hydrate();
    const guestId = useMetaStore.getState().guestId;

    // Submit 22 runs to endless board
    for (let i = 1; i <= 22; i++) {
      useMetaStore.getState().submitLeaderboardEntry({
        entry: makeEntry({
          id: `run-${i}`,
          boardKey: ENDLESS_BOARD_KEY,
          guestId,
          finalScore: i * 100,
        }),
        victory: false,
      });
    }

    const bucket = useMetaStore.getState().leaderboards[ENDLESS_BOARD_KEY];
    expect(bucket).toHaveLength(MAX_LEADERBOARD_ENTRIES);
    expect(bucket[0].finalScore).toBe(2200);
    expect(bucket[19].finalScore).toBe(300);

    // Re-submitting same runId does NOT double-award metaCoins
    const coinsBefore = useMetaStore.getState().coins;
    const dup = useMetaStore.getState().submitLeaderboardEntry({
      entry: makeEntry({
        id: 'run-22',
        boardKey: ENDLESS_BOARD_KEY,
        guestId,
        finalScore: 2200,
      }),
      victory: true,
    });
    expect(dup.alreadyRecorded).toBe(true);
    expect(dup.metaCoinsAwarded).toBe(0);
    expect(useMetaStore.getState().coins).toBe(coinsBefore);

    // New record on a Topic board gets rank #1 and isNewRecord=true
    const topicRes = useMetaStore.getState().submitLeaderboardEntry({
      entry: makeEntry({
        id: 'topic-run-1',
        boardKey: 'topic:sweet_vs_salty_tofu',
        guestId,
        finalScore: 6800,
      }),
      victory: true,
    });
    expect(topicRes.rank).toBe(1);
    expect(topicRes.isNewRecord).toBe(true);
    expect(topicRes.metaCoinsAwarded).toBeGreaterThan(100);

    // Renaming playerName updates local entries owned by guestId
    expect(sanitizePlayerName('   ')).toBe('林间旅人');
    const clean = useMetaStore.getState().setPlayerName('橡果剑圣');
    expect(clean).toBe('橡果剑圣');
    expect(
      useMetaStore.getState().leaderboards['topic:sweet_vs_salty_tofu'][0]
        .playerName
    ).toBe('橡果剑圣');

    // Merge helper deduplicates cloud + local cleanly
    const merged = mergeLeaderboardEntries(
      [makeEntry({ id: 'run-22', finalScore: 2200, playerName: '云端同步版' })],
      bucket,
      20
    );
    expect(merged).toHaveLength(20);
    expect(merged[0].playerName).toBe('云端同步版');
  });
});
