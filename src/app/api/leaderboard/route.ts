import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp } from '@/ai/rateLimit';
import {
  ENDLESS_BOARD_KEY,
  MAX_LEADERBOARD_ENTRIES,
  isValidBoardKey,
  sanitizePlayerName,
  sanitizeTopQuote,
} from '@/config/leaderboard';
import type { LeaderboardEntry } from '@/game/core/types';
import { getLeaderboardRepository } from '@/server/leaderboardRepo';

const WINDOW_MS = 60_000;
const GET_LIMIT_PER_MIN = 60;
const POST_LIMIT_PER_MIN = 20;

const getRateMap = new Map<string, number[]>();
const postRateMap = new Map<string, number[]>();

function checkLeaderboardRateLimit(
  map: Map<string, number[]>,
  ip: string,
  limit: number
): boolean {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const prev = map.get(ip) ?? [];
  const active = prev.filter((ts) => ts > cutoff);
  if (active.length >= limit) {
    map.set(ip, active);
    return false;
  }
  active.push(now);
  map.set(ip, active);
  if (map.size > 500) {
    for (const [k, list] of map.entries()) {
      const kept = list.filter((ts) => ts > cutoff);
      if (kept.length === 0) map.delete(k);
      else map.set(k, kept);
    }
  }
  return true;
}

const SubmitLeaderboardSchema = z.object({
  id: z.string().trim().min(4).max(96),
  boardKey: z
    .string()
    .trim()
    .refine((v) => isValidBoardKey(v), 'Invalid boardKey'),
  guestId: z.string().trim().min(4).max(96),
  playerName: z.string().max(48).optional().default('林间旅人'),
  heroId: z.enum(['acorn_knight', 'firefly_weaver', 'feather_ranger']),
  finalWeaponId: z.string().trim().min(1).max(64),
  heroLevel: z.number().int().min(1).max(999),
  finalScore: z.number().int().min(0).max(5_000_000),
  realtimeScore: z.number().int().min(0).max(5_000_000),
  settlementBonus: z.number().int().min(0).max(500_000),
  grade: z.enum(['S', 'A', 'B', 'C']),
  kills: z.number().int().min(0).max(500_000),
  maxFloor: z.number().int().min(1).max(999),
  durationSec: z.number().int().min(0).max(86_400),
  topQuote: z.string().max(120).optional().default(''),
  createdAt: z.string().trim().min(8).max(64).optional(),
});

export async function GET(req: Request) {
  const ip = getClientIp(req);
  if (!checkLeaderboardRateLimit(getRateMap, ip, GET_LIMIT_PER_MIN)) {
    return NextResponse.json(
      { ok: false, error: 'RATE_LIMITED' },
      { status: 429 }
    );
  }

  const url = new URL(req.url);
  const rawBoardKey = (
    url.searchParams.get('boardKey') || ENDLESS_BOARD_KEY
  ).trim();
  if (!isValidBoardKey(rawBoardKey)) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_BOARD_KEY' },
      { status: 400 }
    );
  }

  const rawLimit = Number.parseInt(
    url.searchParams.get('limit') || String(MAX_LEADERBOARD_ENTRIES),
    10
  );
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(50, rawLimit))
    : MAX_LEADERBOARD_ENTRIES;

  const repo = getLeaderboardRepository();
  try {
    const entries = await repo.getTopEntries(rawBoardKey, limit);
    return NextResponse.json({
      ok: true,
      storage: repo.storageMode,
      boardKey: rawBoardKey,
      entries,
    });
  } catch {
    // Graceful degradation: never fail the client UI if cloud DB is unreachable
    return NextResponse.json({
      ok: true,
      storage: 'local',
      boardKey: rawBoardKey,
      entries: [],
    });
  }
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkLeaderboardRateLimit(postRateMap, ip, POST_LIMIT_PER_MIN)) {
    return NextResponse.json(
      { ok: false, error: 'RATE_LIMITED' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = SubmitLeaderboardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'VALIDATION_FAILED' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const entry: LeaderboardEntry = {
    id: data.id,
    boardKey: data.boardKey,
    guestId: data.guestId,
    userId: null, // V1.1 unauthenticated guest mode; V1.2 attaches auth userId
    playerName: sanitizePlayerName(data.playerName),
    heroId: data.heroId,
    finalWeaponId: data.finalWeaponId,
    heroLevel: data.heroLevel,
    finalScore: data.finalScore,
    realtimeScore: data.realtimeScore,
    settlementBonus: data.settlementBonus,
    grade: data.grade,
    kills: data.kills,
    maxFloor: data.maxFloor,
    durationSec: data.durationSec,
    topQuote: sanitizeTopQuote(data.topQuote),
    createdAt: data.createdAt || new Date().toISOString(),
  };

  const repo = getLeaderboardRepository();
  try {
    const submitted = await repo.submitEntry(entry);
    return NextResponse.json({
      ok: true,
      storage: repo.storageMode,
      entry: submitted.entry,
      rank: submitted.rank,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      storage: 'local',
      entry,
      rank: 0,
    });
  }
}
