import {
  MAX_LEADERBOARD_ENTRIES,
  buildLeaderboardMetadataJson,
  extractLeaderboardDetailFromMetadata,
  sanitizePlayerName,
  sanitizeTopQuote,
} from '@/config/leaderboard';
import type {
  HeroId,
  LeaderboardEntry,
  LeaderboardStorageMode,
} from '@/game/core/types';

export interface LeaderboardSubmitResponse {
  entry: LeaderboardEntry;
  rank: number;
}

/**
 * Storage-agnostic leaderboard repository contract (V1.4).
 *
 * - Without cloud DB env vars, `NoopLocalLeaderboardRepo` is used so the API
 *   responds cleanly with `{ storage: 'local', entries: [] }` and zero errors
 *   while clients persist Top-20 boards in `useMetaStore` v2.
 * - When `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are configured,
 *   `SupabaseRestLeaderboardRepo` reads/writes Postgres `leaderboard_entries`
 *   (matching `db/schema.sql`) via native fetch without extra runtime deps.
 * - V1.4 compact detail fields (`highlights`, `adhdRoute`, `aiComment`,
 *   `topicTitle`, `seedWord`, `adhdMaxDrift`, `adhdDomainsCount`) are persisted
 *   inside the bounded `metadata` JSONB column (<= 1024 B, <1.2 KB per row).
 */
export interface LeaderboardRepository {
  readonly storageMode: LeaderboardStorageMode;
  getTopEntries(boardKey: string, limit: number): Promise<LeaderboardEntry[]>;
  submitEntry(entry: LeaderboardEntry): Promise<LeaderboardSubmitResponse>;
  claimGuestEntries(guestId: string, userId: string): Promise<number>;
}

const VALID_HEROES = new Set<HeroId>([
  'acorn_knight',
  'firefly_weaver',
  'feather_ranger',
]);

const VALID_GRADES = new Set<LeaderboardEntry['grade']>(['S', 'A', 'B', 'C']);

interface DbLeaderboardRow {
  id: string;
  board_key: string;
  guest_id: string;
  user_id: string | null;
  player_name: string;
  hero_id: string;
  final_weapon_id: string;
  hero_level: number;
  final_score: number;
  realtime_score: number;
  settlement_bonus: number;
  grade: string;
  kills: number;
  max_floor: number;
  duration_sec: number;
  top_quote: string;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

function rowToEntry(row: DbLeaderboardRow): LeaderboardEntry {
  const heroId: HeroId = VALID_HEROES.has(row.hero_id as HeroId)
    ? (row.hero_id as HeroId)
    : 'acorn_knight';
  const grade: LeaderboardEntry['grade'] = VALID_GRADES.has(
    row.grade as LeaderboardEntry['grade']
  )
    ? (row.grade as LeaderboardEntry['grade'])
    : 'C';
  const boardKey = String(row.board_key);
  const detail = extractLeaderboardDetailFromMetadata(row.metadata, boardKey);

  return {
    id: String(row.id),
    boardKey,
    guestId: String(row.guest_id),
    userId: row.user_id ? String(row.user_id) : null,
    playerName: sanitizePlayerName(row.player_name),
    heroId,
    finalWeaponId: String(row.final_weapon_id || 'knight_acorn_blade'),
    heroLevel: Math.max(1, Math.floor(Number(row.hero_level) || 1)),
    finalScore: Math.max(0, Math.floor(Number(row.final_score) || 0)),
    realtimeScore: Math.max(0, Math.floor(Number(row.realtime_score) || 0)),
    settlementBonus: Math.max(0, Math.floor(Number(row.settlement_bonus) || 0)),
    grade,
    kills: Math.max(0, Math.floor(Number(row.kills) || 0)),
    maxFloor: Math.max(1, Math.floor(Number(row.max_floor) || 1)),
    durationSec: Math.max(0, Math.floor(Number(row.duration_sec) || 0)),
    topQuote: sanitizeTopQuote(row.top_quote),
    ...detail,
    createdAt:
      typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : new Date().toISOString(),
  };
}

function entryToRow(entry: LeaderboardEntry): DbLeaderboardRow {
  return {
    id: entry.id,
    board_key: entry.boardKey,
    guest_id: entry.guestId,
    user_id: entry.userId,
    player_name: sanitizePlayerName(entry.playerName),
    hero_id: entry.heroId,
    final_weapon_id: entry.finalWeaponId,
    hero_level: Math.max(1, Math.floor(entry.heroLevel)),
    final_score: Math.max(0, Math.floor(entry.finalScore)),
    realtime_score: Math.max(0, Math.floor(entry.realtimeScore)),
    settlement_bonus: Math.max(0, Math.floor(entry.settlementBonus)),
    grade: entry.grade,
    kills: Math.max(0, Math.floor(entry.kills)),
    max_floor: Math.max(1, Math.floor(entry.maxFloor)),
    duration_sec: Math.max(0, Math.floor(entry.durationSec)),
    top_quote: sanitizeTopQuote(entry.topQuote),
    metadata: buildLeaderboardMetadataJson(entry),
    created_at: entry.createdAt,
  };
}

/**
 * Local-only fallback repository when no Postgres / Supabase connection is
 * configured. Returns empty cloud lists cleanly with zero runtime errors.
 */
export class NoopLocalLeaderboardRepo implements LeaderboardRepository {
  readonly storageMode: LeaderboardStorageMode = 'local';

  async getTopEntries(
    _boardKey: string,
    _limit: number
  ): Promise<LeaderboardEntry[]> {
    void _boardKey;
    void _limit;
    return [];
  }

  async submitEntry(
    entry: LeaderboardEntry
  ): Promise<LeaderboardSubmitResponse> {
    return { entry, rank: 0 };
  }

  async claimGuestEntries(
    _guestId: string,
    _userId: string
  ): Promise<number> {
    void _guestId;
    void _userId;
    return 0;
  }
}

/**
 * Postgres-backed repository over Supabase PostgREST (`db/schema.sql`).
 * Activated automatically when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`
 * are configured in environment variables.
 */
export class SupabaseRestLeaderboardRepo implements LeaderboardRepository {
  readonly storageMode: LeaderboardStorageMode = 'postgres';
  private readonly baseUrl: string;
  private readonly serviceKey: string;

  constructor(baseUrl: string, serviceKey: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.serviceKey = serviceKey;
  }

  private buildHeaders(extra?: Record<string, string>): HeadersInit {
    return {
      apikey: this.serviceKey,
      Authorization: `Bearer ${this.serviceKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  async getTopEntries(
    boardKey: string,
    limit: number
  ): Promise<LeaderboardEntry[]> {
    const safeLimit = Math.max(
      1,
      Math.min(50, Math.floor(limit || MAX_LEADERBOARD_ENTRIES))
    );
    const params = new URLSearchParams({
      select: '*',
      board_key: `eq.${boardKey}`,
      order: 'final_score.desc,created_at.asc',
      limit: String(safeLimit),
    });
    const res = await fetch(
      `${this.baseUrl}/rest/v1/leaderboard_entries?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      throw new Error(`Supabase leaderboard GET failed (${res.status})`);
    }
    const rows = (await res.json()) as DbLeaderboardRow[];
    return Array.isArray(rows) ? rows.map(rowToEntry) : [];
  }

  async submitEntry(
    entry: LeaderboardEntry
  ): Promise<LeaderboardSubmitResponse> {
    const row = entryToRow(entry);
    const res = await fetch(`${this.baseUrl}/rest/v1/leaderboard_entries`, {
      method: 'POST',
      headers: this.buildHeaders({
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify(row),
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Supabase leaderboard POST failed (${res.status})`);
    }
    const insertedRows = (await res.json()) as DbLeaderboardRow[];
    const saved =
      Array.isArray(insertedRows) && insertedRows[0]
        ? rowToEntry(insertedRows[0])
        : entry;

    // Query exact rank (1 + count of higher scores in same board)
    const countParams = new URLSearchParams({
      select: 'id',
      board_key: `eq.${saved.boardKey}`,
      final_score: `gt.${saved.finalScore}`,
    });
    const countRes = await fetch(
      `${this.baseUrl}/rest/v1/leaderboard_entries?${countParams.toString()}`,
      {
        method: 'HEAD',
        headers: this.buildHeaders({ Prefer: 'count=exact' }),
        cache: 'no-store',
      }
    );
    let rank = 1;
    const contentRange = countRes.headers.get('content-range');
    if (contentRange) {
      const totalStr = contentRange.split('/')[1];
      const higherCount = Number.parseInt(totalStr ?? '0', 10);
      if (Number.isFinite(higherCount) && higherCount >= 0) {
        rank = higherCount + 1;
      }
    }
    return { entry: saved, rank };
  }

  async claimGuestEntries(guestId: string, userId: string): Promise<number> {
    const params = new URLSearchParams({
      guest_id: `eq.${guestId}`,
      user_id: 'is.null',
    });
    const res = await fetch(
      `${this.baseUrl}/rest/v1/leaderboard_entries?${params.toString()}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({ user_id: userId }),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      throw new Error(`Supabase leaderboard claim failed (${res.status})`);
    }
    const updated = (await res.json()) as unknown[];
    return Array.isArray(updated) ? updated.length : 0;
  }
}

const noopRepo = new NoopLocalLeaderboardRepo();

export function getLeaderboardRepository(
  env: Record<string, string | undefined> = process.env
): LeaderboardRepository {
  const supabaseUrl = (
    env.SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (supabaseUrl && serviceKey) {
    return new SupabaseRestLeaderboardRepo(supabaseUrl, serviceKey);
  }
  return noopRepo;
}
