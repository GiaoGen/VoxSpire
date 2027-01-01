import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as submitLeaderboardPost } from '@/app/api/leaderboard/route';
import {
  CUSTOM_TOPIC_BOARD_KEY,
  ENDLESS_BOARD_KEY,
  LEADERBOARD_BOARDS,
  LEADERBOARD_LIMITS,
  MAX_LEADERBOARD_ENTRIES,
  buildChallengeTargetFromEntry,
  buildLeaderboardMetadataJson,
  getBoardKeyForRun,
  isValidBoardKey,
  mergeLeaderboardEntries,
  sanitizeAdhdRoute,
  sanitizeHighlights,
  sanitizeLeaderboardDetail,
  sanitizePlayerName,
  utf8ByteLength,
} from '@/config/leaderboard';
import { DEBATE_TOPICS, getTopicById, pickRandomTopic } from '@/config/topics';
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
    ...overrides,
    id: overrides.id ?? 'run-test-1',
    boardKey: overrides.boardKey ?? ENDLESS_BOARD_KEY,
    guestId: overrides.guestId ?? 'guest-abc-123',
    userId: overrides.userId ?? null,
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

  it('expands DEBATE_TOPICS to 12 neutral official topics with pickRandomTopic & curated boards', () => {
    expect(DEBATE_TOPICS).toHaveLength(12);
    // All 6 legacy topic IDs preserved
    for (const legacyId of [
      'sweet_vs_salty_tofu',
      'ai_replaces_creativity',
      'work_from_home',
      'cats_vs_dogs',
      'early_bird_vs_night_owl',
      'pineapple_on_pizza',
    ]) {
      expect(getTopicById(legacyId)).toBeDefined();
    }
    for (const topic of DEBATE_TOPICS) {
      expect('sideZh' in topic).toBe(false);
      expect('sideEn' in topic).toBe(false);
      expect(topic.emoji.length).toBeGreaterThan(0);
      expect(topic.categoryZh.length).toBeGreaterThan(0);
      expect(topic.promptHintZh.length).toBeGreaterThan(0);
    }

    // pickRandomTopic never returns the excluded topic
    for (let i = 0; i < 20; i++) {
      const picked = pickRandomTopic('sweet_vs_salty_tofu');
      expect(picked.id).not.toBe('sweet_vs_salty_tofu');
    }

    // Default board list has Endless + 12 official topics (no custom tab)
    expect(LEADERBOARD_BOARDS).toHaveLength(13);
    expect(
      LEADERBOARD_BOARDS.some((b) => b.key === CUSTOM_TOPIC_BOARD_KEY)
    ).toBe(false);
  });

  it('strictly bounds V1.4 detail metadata below 1024 bytes and strips cross-mode fields', () => {
    const longZh = '这是一段极其冗长的中文金句测试文本用来验证绝对不会发生数据库字段膨胀或者突破字节上限的情况';
    const highlights = sanitizeHighlights([
      { text: longZh, wowType: 'ANALOGY' },
      { text: `2:${longZh}`, wowType: 'REBUTTAL' },
      { text: `3:${longZh}`, wowType: 'HUMOR' },
      { text: `4:${longZh}`, wowType: 'INSIGHT' },
    ]);
    expect(highlights).toHaveLength(3);
    for (const h of highlights) {
      expect(Array.from(h.text).length).toBeLessThanOrEqual(
        LEADERBOARD_LIMITS.MAX_HIGHLIGHT_TEXT_CHARS
      );
    }

    // ADHD route with 16 nodes gets uniformly sampled to 10 while preserving head & tail
    const longRoute = Array.from({ length: 16 }, (_, i) => `点${i + 1}超长思维节点测试`);
    const sampled = sanitizeAdhdRoute(longRoute);
    expect(sampled).toHaveLength(10);
    expect(sampled[0]).toContain('点1');
    expect(sampled[9]).toContain('点16');
    for (const node of sampled) {
      expect(utf8ByteLength(node)).toBeLessThanOrEqual(
        LEADERBOARD_LIMITS.MAX_ADHD_NODE_BYTES
      );
    }

    // Worst-case ADHD metadata stays <= 1024 bytes & strips topicTitle
    const adhdDetail = sanitizeLeaderboardDetail(
      {
        highlights,
        adhdRoute: longRoute,
        aiComment: longZh + longZh,
        topicTitle: '不应出现在ADHD榜',
        seedWord: '冰美式超级无敌加浓双倍浓缩咖啡拿铁',
        adhdMaxDrift: 145,
        adhdDomainsCount: 99,
      },
      ENDLESS_BOARD_KEY
    );
    expect(adhdDetail.topicTitle).toBeUndefined();
    expect(adhdDetail.adhdMaxDrift).toBe(100);
    expect(adhdDetail.adhdDomainsCount).toBe(50);
    expect(utf8ByteLength(JSON.stringify(adhdDetail))).toBeLessThanOrEqual(
      LEADERBOARD_LIMITS.MAX_METADATA_BYTES
    );

    // Topic metadata strips ADHD fields & stays <= 1024 bytes
    const topicDetail = sanitizeLeaderboardDetail(
      {
        highlights,
        adhdRoute: ['冰美式', '熬夜'],
        seedWord: '冰美式',
        adhdMaxDrift: 88,
        aiComment: longZh,
        topicTitle: '短视频是在开阔眼界，还是在偷走专注力？',
      },
      'topic:short_video'
    );
    expect(topicDetail.adhdRoute).toBeUndefined();
    expect(topicDetail.seedWord).toBeUndefined();
    expect(topicDetail.adhdMaxDrift).toBeUndefined();
    expect(topicDetail.topicTitle).toBeTruthy();
    expect(utf8ByteLength(JSON.stringify(topicDetail))).toBeLessThanOrEqual(
      LEADERBOARD_LIMITS.MAX_METADATA_BYTES
    );
  });

  it('round-trips V1.4 metadata JSONB in SupabaseRestLeaderboardRepo and builds accurate challenge targets', async () => {
    const postedRows: Record<string, unknown>[] = [];
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const row = JSON.parse(String(init.body)) as Record<string, unknown>;
        postedRows.push(row);
        return new Response(JSON.stringify([row]), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (init?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'content-range': '0-0/0' },
        });
      }
      return new Response('[]', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const repo = new SupabaseRestLeaderboardRepo(
      'https://example.supabase.co',
      'srv-secret'
    );
    const adhdEntry = makeEntry({
      id: 'run-adhd-v14',
      boardKey: ENDLESS_BOARD_KEY,
      seedWord: '冰美式',
      adhdRoute: ['冰美式', '咖啡因', '熬夜', '黑洞'],
      adhdMaxDrift: 84,
      adhdDomainsCount: 4,
      aiComment: '脑洞从咖啡杯一路跃迁到天体物理！',
      highlights: [{ text: '冰美式是打工人的时间折叠器', wowType: 'ANALOGY' }],
    });

    const submitted = await repo.submitEntry(adhdEntry);
    expect(postedRows).toHaveLength(1);
    expect(postedRows[0]?.metadata).toEqual(
      buildLeaderboardMetadataJson(adhdEntry)
    );
    expect(submitted.entry.seedWord).toBe('冰美式');
    expect(submitted.entry.adhdRoute).toEqual(['冰美式', '咖啡因', '熬夜', '黑洞']);
    expect(submitted.entry.adhdMaxDrift).toBe(84);
    expect(submitted.entry.highlights?.[0]?.wowType).toBe('ANALOGY');

    // Challenge target builder for ADHD resolves emoji from seed bank
    const adhdChallenge = buildChallengeTargetFromEntry(submitted.entry);
    expect(adhdChallenge).toMatchObject({
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      adhdSeedWord: '冰美式',
      adhdSeedEmoji: '☕',
      targetScore: adhdEntry.finalScore,
      sourceEntryId: 'run-adhd-v14',
    });

    // Challenge target builder for Topic resolves official topicId
    const topicChallenge = buildChallengeTargetFromEntry(
      makeEntry({
        id: 'run-topic-v14',
        boardKey: 'topic:short_video',
        topicTitle: '短视频是在开阔眼界，还是在偷走专注力？',
      })
    );
    expect(topicChallenge).toMatchObject({
      mode: 'topic',
      boardKey: 'topic:short_video',
      topicId: 'short_video',
    });
  });

  it('rejects oversized POST /api/leaderboard bodies (413) and strips raw utterance logs', async () => {
    const hugeReq = new Request('http://localhost/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      body: JSON.stringify({
        ...makeEntry(),
        utterances: Array.from({ length: 100 }, (_, i) => ({
          id: `u-${i}`,
          text: '超长原始对话日志绝对不能进入排行榜表'.repeat(5),
        })),
      }),
    });
    const hugeRes = await submitLeaderboardPost(hugeReq);
    expect(hugeRes.status).toBe(413);

    const normalReq = new Request('http://localhost/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
      body: JSON.stringify({
        ...makeEntry({
          id: 'run-api-v14',
          boardKey: 'topic:immortality',
          topicTitle: '如果人类能永生，这是祝福还是诅咒？',
          highlights: [{ text: '有限的生命才让每一次相遇发光', wowType: 'INSIGHT' }],
          aiComment: '立意深刻，收放自如。',
        }),
        utterances: [{ id: 'u1', text: '不应该被保留的原始记录' }],
      }),
    });
    const okRes = await submitLeaderboardPost(normalReq);
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { ok: boolean; entry: Record<string, unknown> };
    expect(json.ok).toBe(true);
    expect('utterances' in json.entry).toBe(false);
    expect(json.entry.topicTitle).toBe('如果人类能永生，这是祝福还是诅咒？');
    expect(json.entry.aiComment).toBe('立意深刻，收放自如。');
  });
});
