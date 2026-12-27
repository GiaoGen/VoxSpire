export type RateLimitBucket = 'stt' | 'llm';

export type RateLimitBlockReason = 'RATE_LIMITED' | 'DAILY_BUDGET_EXCEEDED';

export interface RateLimitCheckOptions {
  isByok?: boolean;
  nowMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
  reason?: RateLimitBlockReason;
}

const WINDOW_MS = 60_000;
const DAY_MS = 86_400_000;
const DEFAULT_STT_LIMIT_PER_MIN = 60;
const DEFAULT_LLM_LIMIT_PER_MIN = 20;
const DEFAULT_DAILY_AI_BUDGET_CALLS = 3000;
const MAX_TRACKED_IPS_BEFORE_SWEEP = 500;

const bucketWindows: Record<RateLimitBucket, Map<string, number[]>> = {
  stt: new Map<string, number[]>(),
  llm: new Map<string, number[]>(),
};

let currentUtcDay = -1;
let dailyGlobalCalls = 0;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function getBucketLimit(bucket: RateLimitBucket): number {
  if (bucket === 'stt') {
    return parsePositiveInt(
      process.env.STT_RATE_LIMIT_PER_MIN,
      DEFAULT_STT_LIMIT_PER_MIN
    );
  }
  return parsePositiveInt(
    process.env.LLM_RATE_LIMIT_PER_MIN,
    DEFAULT_LLM_LIMIT_PER_MIN
  );
}

function getDailyBudgetLimit(): number {
  return parsePositiveInt(
    process.env.DAILY_AI_BUDGET_CALLS,
    DEFAULT_DAILY_AI_BUDGET_CALLS
  );
}

function pruneWindow(timestamps: number[], nowMs: number): number[] {
  const cutoff = nowMs - WINDOW_MS;
  let firstValid = 0;
  while (firstValid < timestamps.length && timestamps[firstValid] <= cutoff) {
    firstValid++;
  }
  return firstValid === 0 ? timestamps : timestamps.slice(firstValid);
}

function sweepStaleIps(map: Map<string, number[]>, nowMs: number): void {
  if (map.size <= MAX_TRACKED_IPS_BEFORE_SWEEP) return;
  for (const [key, list] of map.entries()) {
    const active = pruneWindow(list, nowMs);
    if (active.length === 0) {
      map.delete(key);
    } else if (active.length !== list.length) {
      map.set(key, active);
    }
  }
}

function syncUtcDay(nowMs: number): number {
  const day = Math.floor(nowMs / DAY_MS);
  if (day !== currentUtcDay) {
    currentUtcDay = day;
    dailyGlobalCalls = 0;
  }
  return day;
}

/**
 * Extracts client IP from reverse-proxy headers (`x-forwarded-for`, `x-real-ip`),
 * falling back to `'local'` for direct/local requests.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  return 'local';
}

/**
 * Checks per-IP 60s sliding-window rate limits (separate for STT and LLM) and
 * the global daily AI call budget fuse.
 *
 * BYOK requests (`isByok: true`) still respect per-IP rate limits, but do NOT
 * count against or get blocked by `DAILY_AI_BUDGET_CALLS`.
 */
export function checkRateLimit(
  bucket: RateLimitBucket,
  ip: string,
  opts?: RateLimitCheckOptions
): RateLimitResult {
  const nowMs = opts?.nowMs ?? Date.now();
  const isByok = Boolean(opts?.isByok);
  const normalizedIp = ip.trim() || 'local';
  const limit = getBucketLimit(bucket);
  const dailyBudget = getDailyBudgetLimit();

  const windowMap = bucketWindows[bucket];
  sweepStaleIps(windowMap, nowMs);

  const existing = windowMap.get(normalizedIp);
  const active = existing ? pruneWindow(existing, nowMs) : [];

  if (active.length >= limit) {
    windowMap.set(normalizedIp, active);
    const oldestTs = active[0];
    const remainingMs = Math.max(1, WINDOW_MS - (nowMs - oldestTs));
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(remainingMs / 1000)),
      remaining: 0,
      reason: 'RATE_LIMITED',
    };
  }

  const day = syncUtcDay(nowMs);
  if (!isByok && dailyGlobalCalls >= dailyBudget) {
    if (active.length > 0) {
      windowMap.set(normalizedIp, active);
    } else {
      windowMap.delete(normalizedIp);
    }
    const nextUtcMidnightMs = (day + 1) * DAY_MS;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((nextUtcMidnightMs - nowMs) / 1000)
    );
    return {
      allowed: false,
      retryAfterSec,
      remaining: 0,
      reason: 'DAILY_BUDGET_EXCEEDED',
    };
  }

  active.push(nowMs);
  windowMap.set(normalizedIp, active);

  const ipRemaining = Math.max(0, limit - active.length);
  if (!isByok) {
    dailyGlobalCalls += 1;
    const budgetRemaining = Math.max(0, dailyBudget - dailyGlobalCalls);
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.min(ipRemaining, budgetRemaining),
    };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: ipRemaining,
  };
}

/**
 * Resets all in-memory rate-limit windows and daily budget counters.
 * Intended exclusively for unit tests.
 */
export function resetRateLimitsForTests(): void {
  bucketWindows.stt.clear();
  bucketWindows.llm.clear();
  currentUtcDay = -1;
  dailyGlobalCalls = 0;
}
