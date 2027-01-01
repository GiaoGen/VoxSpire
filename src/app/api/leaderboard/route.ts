import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp } from '@/ai/rateLimit';
import {
  ENDLESS_BOARD_KEY,
  LEADERBOARD_LIMITS,
  MAX_LEADERBOARD_ENTRIES,
  isValidBoardKey,
  sanitizeLeaderboardDetail,
  sanitizePlayerName,
  sanitizeTopQuote,
  utf8ByteLength,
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

const WowTypeEnum = z.enum([
  'ANALOGY',
  'REBUTTAL',
  'HUMOR',
  'INSIGHT',
  'STORY',
]);

const HighlightSchema = z.object({
  text: z.string().max(120),
  wowType: WowTypeEnum.optional(),
});

// Unknown fields (e.g. raw `utterances`, `fullText`) are stripped automatically by Zod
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
  finalScore: z.number().int().min(0).max(5_500_000),
  realtimeScore: z.number().int().min(0).max(5_000_000),
  settlementBonus: z.number().int().min(0).max(500_000),
  grade: z.enum(['S', 'A', 'B', 'C']),
  kills: z.number().int().min(0).max(500_000),
  maxFloor: z.number().int().min(1).max(999),
  durationSec: z.number().int().min(0).max(86_400),
  topQuote: z.string().max(120).optional().default(''),
  // V1.4 compact detail fields (strictly bounded & sanitized below)
  highlights: z.array(HighlightSchema).max(6).optional(),
  adhdRoute: z.array(z.string().max(48)).max(24).optional(),
  aiComment: z.string().max(160).optional(),
  topicTitle: z.string().max(80).optional(),
  seedWord: z.string().max(64).optional(),
  adhdMaxDrift: z.number().min(0).max(100).optional(),
  adhdDomainsCount: z.number().min(0).max(50).optional(),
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

  let rawText = '';
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  if (utf8ByteLength(rawText) > LEADERBOARD_LIMITS.MAX_POST_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'PAYLOAD_TOO_LARGE' },
      { status: 413 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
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
  const detail = sanitizeLeaderboardDetail(
    {
      highlights: data.highlights,
      adhdRoute: data.adhdRoute,
      aiComment: data.aiComment,
      topicTitle: data.topicTitle,
      seedWord: data.seedWord,
      adhdMaxDrift: data.adhdMaxDrift,
      adhdDomainsCount: data.adhdDomainsCount,
    },
    data.boardKey
  );

  const entry: LeaderboardEntry = {
    id: data.id,
    boardKey: data.boardKey,
    guestId: data.guestId,
    userId: null, // Guest mode; auth claim binds userId once Auth lands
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
    ...detail,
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
