import { randomUUID } from 'node:crypto';
import {
  PLAN_QUOTAS,
  getQuotaSpecForTier,
  type PlanTierId,
} from '@/config/plans';
import { isSupabaseConfigured, supabaseRpc } from '@/server/supabaseAdmin';

/**
 * Distributed Quota & Anti-AFK Hard-Cap Guard (V2.0).
 *
 * - Production (Supabase Pro configured): delegates atomically to Postgres
 *   `private.check_and_consume_ai_quota(...)` SECURITY DEFINER RPC.
 * - Local / CI fallback (no Supabase env): uses a faithful in-memory mirror
 *   enforcing identical rules:
 *     * Guest: 1 lifetime run
 *     * Free:  3/day, 12/week
 *     * Plus:  12/day, 50/week
 *     * Pro:   25/day, 120/week
 *     * Automatic debit of `voicePackRuns` ONLY after daily or weekly plan pool is full
 *     * Per-run anti-AFK caps: 600s STT / 90 STT calls / 48 LLM calls (Pro: 900s / 135 / 72)
 *     * Global daily budget circuit breaker
 */

export type QuotaSource = 'guest_trial' | 'plan' | 'voice_pack' | 'browser_mic';

export type QuotaBlockReason =
  | 'RATE_LIMITED'
  | 'GLOBAL_BUDGET_CIRCUIT_OPEN'
  | 'GUEST_TRIAL_EXHAUSTED'
  | 'DAILY_QUOTA_EXCEEDED'
  | 'WEEKLY_QUOTA_EXCEEDED'
  | 'RUN_STT_CAP_EXCEEDED'
  | 'RUN_LLM_CAP_EXCEEDED'
  | 'INVALID_RUN_SESSION';

export interface RunStartQuotaInput {
  subjectKey: string;
  userId?: string | null;
  guestId?: string | null;
  tier: PlanTierId;
  mode: string;
  boardKey: string;
  voicePackRuns?: number;
  nowMs?: number;
  env?: Record<string, string | undefined>;
}

export interface RunStartQuotaResult {
  allowed: boolean;
  source: QuotaSource;
  runId: string | null;
  tier: PlanTierId;
  remainingDaily: number;
  remainingWeekly: number;
  voicePackRuns: number;
  reason?: QuotaBlockReason;
  fallbackMode?: 'browser_mic';
}

export interface RunTickInput {
  runId: string;
  subjectKey: string;
  tier: PlanTierId;
  sttSecondsDelta?: number;
  nowMs?: number;
  env?: Record<string, string | undefined>;
}

export interface RunTickResult {
  allowed: boolean;
  tier: PlanTierId;
  reason?: QuotaBlockReason;
  sttSecondsUsed?: number;
  maxSttSeconds?: number;
  llmCalls?: number;
  maxLlmCalls?: number;
}

interface MemoryLedgerRow {
  planRunsUsed: number;
  packRunsUsed: number;
  sttSecondsUsed: number;
  sttCalls: number;
  llmCalls: number;
}

interface MemoryRunSession {
  runId: string;
  subjectKey: string;
  tier: PlanTierId;
  sttSecondsUsed: number;
  sttCalls: number;
  llmCalls: number;
  status: 'active' | 'completed';
}

interface MemoryGlobalBudget {
  totalRuns: number;
  totalSttSeconds: number;
  totalLlmCalls: number;
  circuitOpen: boolean;
}

const DEFAULT_GLOBAL_MAX_RUNS = 20_000;
const DEFAULT_GLOBAL_MAX_LLM = 250_000;
const DEFAULT_BURST_PER_MIN = 30;
const DAY_MS = 86_400_000;

// In-memory state for local / CI fallback
const memoryLedger = new Map<string, Map<string, MemoryLedgerRow>>();
const memoryVoicePacks = new Map<string, number>();
const memoryRunSessions = new Map<string, MemoryRunSession>();
const memoryGlobalBudgets = new Map<string, MemoryGlobalBudget>();
const memoryBurstWindows = new Map<string, number>();

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function toUtcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function getRecentUtcDayKeys(nowMs: number, days: number): string[] {
  const keys: string[] = [];
  for (let i = 0; i < days; i++) {
    keys.push(toUtcDayKey(nowMs - i * DAY_MS));
  }
  return keys;
}

function getOrCreateSubjectLedger(
  subjectKey: string
): Map<string, MemoryLedgerRow> {
  let map = memoryLedger.get(subjectKey);
  if (!map) {
    map = new Map<string, MemoryLedgerRow>();
    memoryLedger.set(subjectKey, map);
  }
  return map;
}

function getOrCreateDayRow(
  subjectMap: Map<string, MemoryLedgerRow>,
  dayKey: string
): MemoryLedgerRow {
  let row = subjectMap.get(dayKey);
  if (!row) {
    row = {
      planRunsUsed: 0,
      packRunsUsed: 0,
      sttSecondsUsed: 0,
      sttCalls: 0,
      llmCalls: 0,
    };
    subjectMap.set(dayKey, row);
  }
  return row;
}

function getOrCreateGlobalBudget(dayKey: string): MemoryGlobalBudget {
  let b = memoryGlobalBudgets.get(dayKey);
  if (!b) {
    b = {
      totalRuns: 0,
      totalSttSeconds: 0,
      totalLlmCalls: 0,
      circuitOpen: false,
    };
    memoryGlobalBudgets.set(dayKey, b);
  }
  return b;
}

function checkMemoryBurst(
  action: string,
  subjectKey: string,
  nowMs: number,
  limit = DEFAULT_BURST_PER_MIN
): boolean {
  const minuteBucket = Math.floor(nowMs / 60_000);
  const key = `${action}:${subjectKey}:${minuteBucket}`;
  const hits = (memoryBurstWindows.get(key) ?? 0) + 1;
  memoryBurstWindows.set(key, hits);
  if (memoryBurstWindows.size > 1000) {
    for (const k of memoryBurstWindows.keys()) {
      const bucketStr = k.split(':').pop();
      if (bucketStr && Number.parseInt(bucketStr, 10) < minuteBucket - 2) {
        memoryBurstWindows.delete(k);
      }
    }
  }
  return hits <= limit;
}

export function setMemoryVoicePackRuns(subjectKey: string, runs: number): void {
  memoryVoicePacks.set(subjectKey, Math.max(0, Math.floor(runs)));
}

export function getMemoryVoicePackRuns(subjectKey: string): number {
  return memoryVoicePacks.get(subjectKey) ?? 0;
}

export function setGlobalCircuitOpenForTests(
  open: boolean,
  nowMs = Date.now()
): void {
  const b = getOrCreateGlobalBudget(toUtcDayKey(nowMs));
  b.circuitOpen = open;
}

export function resetQuotaGuardForTests(): void {
  memoryLedger.clear();
  memoryVoicePacks.clear();
  memoryRunSessions.clear();
  memoryGlobalBudgets.clear();
  memoryBurstWindows.clear();
}

export async function consumeRunStart(
  input: RunStartQuotaInput
): Promise<RunStartQuotaResult> {
  const env = input.env ?? process.env;
  const globalMaxRuns = parsePositiveInt(
    env.GLOBAL_DAILY_MAX_RUNS,
    DEFAULT_GLOBAL_MAX_RUNS
  );
  const globalMaxLlm = parsePositiveInt(
    env.GLOBAL_DAILY_MAX_LLM_CALLS,
    DEFAULT_GLOBAL_MAX_LLM
  );

  // Cloud path: Supabase Pro atomic RPC
  if (isSupabaseConfigured(env)) {
    try {
      const rpcRes = await supabaseRpc<Record<string, unknown>>(
        'check_and_consume_ai_quota',
        {
          p_action: 'run_start',
          p_subject_key: input.subjectKey,
          p_user_id: input.userId ?? null,
          p_guest_id: input.guestId ?? null,
          p_tier: input.tier,
          p_mode: input.mode,
          p_board_key: input.boardKey,
          p_burst_limit: DEFAULT_BURST_PER_MIN,
          p_global_max_runs: globalMaxRuns,
          p_global_max_llm: globalMaxLlm,
        },
        { schema: 'private', env }
      );
      const allowed = Boolean(rpcRes.allowed);
      const resolvedTier = (
        typeof rpcRes.tier === 'string' && rpcRes.tier in PLAN_QUOTAS
          ? rpcRes.tier
          : input.tier
      ) as PlanTierId;
      return {
        allowed,
        source: allowed
          ? ((rpcRes.source as QuotaSource) || 'plan')
          : 'browser_mic',
        runId: typeof rpcRes.run_id === 'string' ? rpcRes.run_id : null,
        tier: resolvedTier,
        remainingDaily: Math.max(0, Number(rpcRes.remaining_daily ?? 0)),
        remainingWeekly: Math.max(0, Number(rpcRes.remaining_weekly ?? 0)),
        voicePackRuns: Math.max(0, Number(rpcRes.voice_pack_runs ?? 0)),
        reason: allowed
          ? undefined
          : ((rpcRes.reason as QuotaBlockReason) || 'DAILY_QUOTA_EXCEEDED'),
        fallbackMode: allowed ? undefined : 'browser_mic',
      };
    } catch {
      // Fall through to memory guard so temporary Supabase blips never hard-crash play
    }
  }

  // Local / in-memory path
  const nowMs = input.nowMs ?? Date.now();
  const dayKey = toUtcDayKey(nowMs);
  const spec = getQuotaSpecForTier(input.tier);

  if (
    typeof input.voicePackRuns === 'number' &&
    !memoryVoicePacks.has(input.subjectKey)
  ) {
    memoryVoicePacks.set(
      input.subjectKey,
      Math.max(0, Math.floor(input.voicePackRuns))
    );
  }
  let packRuns = memoryVoicePacks.get(input.subjectKey) ?? 0;

  if (!checkMemoryBurst('run_start', input.subjectKey, nowMs)) {
    return {
      allowed: false,
      source: 'browser_mic',
      runId: null,
      tier: input.tier,
      remainingDaily: 0,
      remainingWeekly: 0,
      voicePackRuns: packRuns,
      reason: 'RATE_LIMITED',
      fallbackMode: 'browser_mic',
    };
  }

  const globalBudget = getOrCreateGlobalBudget(dayKey);
  if (globalBudget.circuitOpen || globalBudget.totalRuns >= globalMaxRuns) {
    return {
      allowed: false,
      source: 'browser_mic',
      runId: null,
      tier: input.tier,
      remainingDaily: 0,
      remainingWeekly: 0,
      voicePackRuns: packRuns,
      reason: 'GLOBAL_BUDGET_CIRCUIT_OPEN',
      fallbackMode: 'browser_mic',
    };
  }

  const subjectMap = getOrCreateSubjectLedger(input.subjectKey);
  const todayRow = getOrCreateDayRow(subjectMap, dayKey);
  let dailyUsed = todayRow.planRunsUsed;

  const weekKeys = getRecentUtcDayKeys(nowMs, 7);
  let weeklyUsed = 0;
  for (const k of weekKeys) {
    weeklyUsed += subjectMap.get(k)?.planRunsUsed ?? 0;
  }

  let source: QuotaSource = 'plan';

  if (input.tier === 'guest') {
    let lifetimeUsed = 0;
    for (const row of subjectMap.values()) {
      lifetimeUsed += row.planRunsUsed;
    }
    const maxLifetime = spec.lifetimeRuns ?? 1;
    if (lifetimeUsed >= maxLifetime) {
      return {
        allowed: false,
        source: 'browser_mic',
        runId: null,
        tier: 'guest',
        remainingDaily: 0,
        remainingWeekly: 0,
        voicePackRuns: 0,
        reason: 'GUEST_TRIAL_EXHAUSTED',
        fallbackMode: 'browser_mic',
      };
    }
    source = 'guest_trial';
    todayRow.planRunsUsed += 1;
    dailyUsed += 1;
    weeklyUsed += 1;
  } else if (dailyUsed < spec.dailyRuns && weeklyUsed < spec.weeklyRuns) {
    source = 'plan';
    todayRow.planRunsUsed += 1;
    dailyUsed += 1;
    weeklyUsed += 1;
  } else if (packRuns > 0) {
    source = 'voice_pack';
    packRuns -= 1;
    memoryVoicePacks.set(input.subjectKey, packRuns);
    todayRow.packRunsUsed += 1;
  } else {
    const reason: QuotaBlockReason =
      dailyUsed >= spec.dailyRuns
        ? 'DAILY_QUOTA_EXCEEDED'
        : 'WEEKLY_QUOTA_EXCEEDED';
    return {
      allowed: false,
      source: 'browser_mic',
      runId: null,
      tier: input.tier,
      remainingDaily: Math.max(0, spec.dailyRuns - dailyUsed),
      remainingWeekly: Math.max(0, spec.weeklyRuns - weeklyUsed),
      voicePackRuns: packRuns,
      reason,
      fallbackMode: 'browser_mic',
    };
  }

  const runId = randomUUID();
  memoryRunSessions.set(runId, {
    runId,
    subjectKey: input.subjectKey,
    tier: input.tier,
    sttSecondsUsed: 0,
    sttCalls: 0,
    llmCalls: 0,
    status: 'active',
  });
  globalBudget.totalRuns += 1;

  return {
    allowed: true,
    source,
    runId,
    tier: input.tier,
    remainingDaily: Math.max(0, spec.dailyRuns - dailyUsed),
    remainingWeekly: Math.max(0, spec.weeklyRuns - weeklyUsed),
    voicePackRuns: packRuns,
  };
}

export async function consumeSttTick(
  input: RunTickInput
): Promise<RunTickResult> {
  const env = input.env ?? process.env;
  const deltaSec = Math.max(0, Math.ceil(input.sttSecondsDelta ?? 0));

  if (isSupabaseConfigured(env)) {
    try {
      const rpcRes = await supabaseRpc<Record<string, unknown>>(
        'check_and_consume_ai_quota',
        {
          p_action: 'stt_tick',
          p_subject_key: input.subjectKey,
          p_tier: input.tier,
          p_run_id: input.runId,
          p_stt_seconds_delta: deltaSec,
          p_burst_limit: 90,
        },
        { schema: 'private', env }
      );
      return {
        allowed: Boolean(rpcRes.allowed),
        tier: input.tier,
        reason: rpcRes.allowed
          ? undefined
          : ((rpcRes.reason as QuotaBlockReason) || 'RUN_STT_CAP_EXCEEDED'),
        sttSecondsUsed: Number(rpcRes.stt_seconds_used ?? 0),
        maxSttSeconds: Number(rpcRes.max_stt_seconds ?? 0),
      };
    } catch {
      // Fallback to memory enforcement
    }
  }

  const nowMs = input.nowMs ?? Date.now();
  const dayKey = toUtcDayKey(nowMs);
  const spec = getQuotaSpecForTier(input.tier);

  let session = memoryRunSessions.get(input.runId);
  if (!session) {
    session = {
      runId: input.runId,
      subjectKey: input.subjectKey,
      tier: input.tier,
      sttSecondsUsed: 0,
      sttCalls: 0,
      llmCalls: 0,
      status: 'active',
    };
    memoryRunSessions.set(input.runId, session);
  }

  if (
    session.sttSecondsUsed + deltaSec > spec.maxSttSecondsPerRun ||
    session.sttCalls + 1 > spec.maxSttCallsPerRun
  ) {
    return {
      allowed: false,
      tier: input.tier,
      reason: 'RUN_STT_CAP_EXCEEDED',
      sttSecondsUsed: session.sttSecondsUsed,
      maxSttSeconds: spec.maxSttSecondsPerRun,
    };
  }

  session.sttSecondsUsed += deltaSec;
  session.sttCalls += 1;

  const subjectMap = getOrCreateSubjectLedger(input.subjectKey);
  const todayRow = getOrCreateDayRow(subjectMap, dayKey);
  todayRow.sttSecondsUsed += deltaSec;
  todayRow.sttCalls += 1;

  const globalBudget = getOrCreateGlobalBudget(dayKey);
  globalBudget.totalSttSeconds += deltaSec;

  return {
    allowed: true,
    tier: input.tier,
    sttSecondsUsed: session.sttSecondsUsed,
    maxSttSeconds: spec.maxSttSecondsPerRun,
  };
}

export async function consumeLlmTick(
  input: RunTickInput
): Promise<RunTickResult> {
  const env = input.env ?? process.env;
  const globalMaxLlm = parsePositiveInt(
    env.GLOBAL_DAILY_MAX_LLM_CALLS,
    DEFAULT_GLOBAL_MAX_LLM
  );

  if (isSupabaseConfigured(env)) {
    try {
      const rpcRes = await supabaseRpc<Record<string, unknown>>(
        'check_and_consume_ai_quota',
        {
          p_action: 'llm_tick',
          p_subject_key: input.subjectKey,
          p_tier: input.tier,
          p_run_id: input.runId,
          p_burst_limit: 60,
          p_global_max_llm: globalMaxLlm,
        },
        { schema: 'private', env }
      );
      return {
        allowed: Boolean(rpcRes.allowed),
        tier: input.tier,
        reason: rpcRes.allowed
          ? undefined
          : ((rpcRes.reason as QuotaBlockReason) || 'RUN_LLM_CAP_EXCEEDED'),
        llmCalls: Number(rpcRes.llm_calls ?? 0),
        maxLlmCalls: Number(rpcRes.max_llm_calls ?? 0),
      };
    } catch {
      // Fallback to memory enforcement
    }
  }

  const nowMs = input.nowMs ?? Date.now();
  const dayKey = toUtcDayKey(nowMs);
  const spec = getQuotaSpecForTier(input.tier);

  const globalBudget = getOrCreateGlobalBudget(dayKey);
  if (globalBudget.circuitOpen || globalBudget.totalLlmCalls >= globalMaxLlm) {
    return {
      allowed: false,
      tier: input.tier,
      reason: 'GLOBAL_BUDGET_CIRCUIT_OPEN',
    };
  }

  let session = memoryRunSessions.get(input.runId);
  if (!session) {
    session = {
      runId: input.runId,
      subjectKey: input.subjectKey,
      tier: input.tier,
      sttSecondsUsed: 0,
      sttCalls: 0,
      llmCalls: 0,
      status: 'active',
    };
    memoryRunSessions.set(input.runId, session);
  }

  if (session.llmCalls + 1 > spec.maxLlmCallsPerRun) {
    return {
      allowed: false,
      tier: input.tier,
      reason: 'RUN_LLM_CAP_EXCEEDED',
      llmCalls: session.llmCalls,
      maxLlmCalls: spec.maxLlmCallsPerRun,
    };
  }

  session.llmCalls += 1;

  const subjectMap = getOrCreateSubjectLedger(input.subjectKey);
  const todayRow = getOrCreateDayRow(subjectMap, dayKey);
  todayRow.llmCalls += 1;
  globalBudget.totalLlmCalls += 1;

  return {
    allowed: true,
    tier: input.tier,
    llmCalls: session.llmCalls,
    maxLlmCalls: spec.maxLlmCallsPerRun,
  };
}
