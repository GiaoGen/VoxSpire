import {
  getQuotaSpecForTier,
  type BillingInterval,
  type PlanTierId,
} from '@/config/plans';
import type {
  ApplyBillingEventResult,
  EntitlementRecord,
  EntitlementSnapshot,
  EntitlementTier,
  NormalizedBillingEvent,
} from './types';

interface SupabaseConfig {
  baseUrl: string;
  serviceKey: string;
}

interface DbEntitlementRow {
  user_id: string;
  tier: string;
  billing_interval: string | null;
  plan_expires_at: string | null;
  voice_pack_runs: number;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// In-Memory Engine (local dev & unit tests when Supabase env is not set)
// ---------------------------------------------------------------------------

const memoryProcessedEvents = new Set<string>();
const memoryEntitlements = new Map<string, EntitlementRecord>();
const memorySubscriptions = new Map<string, Record<string, unknown>>();

export function resetInMemoryBillingStore(): void {
  memoryProcessedEvents.clear();
  memoryEntitlements.clear();
  memorySubscriptions.clear();
}

export function getInMemoryProcessedEventCount(): number {
  return memoryProcessedEvents.size;
}

// ---------------------------------------------------------------------------
// Supabase Config & PostgREST Helpers
// ---------------------------------------------------------------------------

function getSupabaseConfig(
  env: Record<string, string | undefined> = process.env
): SupabaseConfig | null {
  const baseUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!baseUrl || !serviceKey) return null;
  return { baseUrl, serviceKey };
}

export function isSupabaseBillingConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getSupabaseConfig(env) !== null;
}

function buildSupabaseHeaders(
  serviceKey: string,
  extra?: Record<string, string>
): HeadersInit {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function normalizeTier(raw: string | null | undefined): EntitlementTier {
  if (raw === 'pro' || raw === 'plus' || raw === 'free') return raw;
  return 'free';
}

function normalizeInterval(
  raw: string | null | undefined
): BillingInterval | null {
  if (raw === 'monthly' || raw === 'yearly') return raw;
  return null;
}

function rowToEntitlement(row: DbEntitlementRow): EntitlementRecord {
  return {
    userId: String(row.user_id),
    tier: normalizeTier(row.tier),
    billingInterval: normalizeInterval(row.billing_interval),
    planExpiresAt:
      typeof row.plan_expires_at === 'string' && row.plan_expires_at
        ? row.plan_expires_at
        : null,
    voicePackRuns: Math.max(0, Math.floor(Number(row.voice_pack_runs) || 0)),
    updatedAt:
      typeof row.updated_at === 'string' && row.updated_at
        ? row.updated_at
        : new Date().toISOString(),
  };
}

function computeNextEntitlement(
  existing: EntitlementRecord | null,
  event: NormalizedBillingEvent,
  nowIso: string
): EntitlementRecord {
  const base: EntitlementRecord = existing ?? {
    userId: event.userId,
    tier: 'free',
    billingInterval: null,
    planExpiresAt: null,
    voicePackRuns: 0,
    updatedAt: nowIso,
  };

  if (event.eventType === 'voice_pass_purchased') {
    const runsToAdd = Math.max(0, Math.floor(event.runsToAdd ?? 0));
    return {
      ...base,
      voicePackRuns: base.voicePackRuns + runsToAdd,
      updatedAt: nowIso,
    };
  }

  if (
    event.eventType === 'subscription_activated' ||
    event.eventType === 'subscription_updated'
  ) {
    return {
      userId: event.userId,
      tier: event.tier ?? base.tier,
      billingInterval:
        event.billingInterval !== undefined
          ? event.billingInterval
          : base.billingInterval,
      planExpiresAt:
        event.planExpiresAt !== undefined
          ? event.planExpiresAt
          : base.planExpiresAt,
      // Never modify or reset user's permanent Voice Pass balance
      voicePackRuns: base.voicePackRuns,
      updatedAt: nowIso,
    };
  }

  // subscription_canceled: gracefully downgrade tier to 'free' while
  // strictly preserving 100% of user's purchased voicePackRuns!
  return {
    userId: event.userId,
    tier: 'free',
    billingInterval: null,
    planExpiresAt:
      event.planExpiresAt !== undefined ? event.planExpiresAt : null,
    voicePackRuns: base.voicePackRuns,
    updatedAt: nowIso,
  };
}

async function fetchSupabaseEntitlement(
  cfg: SupabaseConfig,
  userId: string
): Promise<EntitlementRecord | null> {
  const params = new URLSearchParams({
    select: '*',
    user_id: `eq.${userId}`,
    limit: '1',
  });
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/user_entitlements?${params.toString()}`,
    {
      method: 'GET',
      headers: buildSupabaseHeaders(cfg.serviceKey),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase user_entitlements GET failed (${res.status})`);
  }
  const rows = (await res.json()) as DbEntitlementRow[];
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rowToEntitlement(rows[0]);
}

async function upsertSupabaseEntitlement(
  cfg: SupabaseConfig,
  record: EntitlementRecord
): Promise<EntitlementRecord> {
  const row: DbEntitlementRow = {
    user_id: record.userId,
    tier: record.tier,
    billing_interval: record.billingInterval,
    plan_expires_at: record.planExpiresAt,
    voice_pack_runs: Math.max(0, Math.floor(record.voicePackRuns)),
    updated_at: record.updatedAt,
  };
  const res = await fetch(`${cfg.baseUrl}/rest/v1/user_entitlements`, {
    method: 'POST',
    headers: buildSupabaseHeaders(cfg.serviceKey, {
      Prefer: 'resolution=merge-duplicates,return=representation',
    }),
    body: JSON.stringify(row),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Supabase user_entitlements UPSERT failed (${res.status})`);
  }
  const rows = (await res.json()) as DbEntitlementRow[];
  if (Array.isArray(rows) && rows[0]) {
    return rowToEntitlement(rows[0]);
  }
  return record;
}

async function upsertSupabaseSubscription(
  cfg: SupabaseConfig,
  event: NormalizedBillingEvent,
  nowIso: string
): Promise<void> {
  if (!event.subscriptionId) return;
  const payload = {
    provider: event.provider,
    provider_subscription_id: event.subscriptionId,
    user_id: event.userId,
    status:
      event.subscriptionStatus ??
      (event.eventType === 'subscription_canceled' ? 'canceled' : 'active'),
    tier: event.tier ?? 'free',
    billing_interval: event.billingInterval ?? null,
    current_period_end: event.planExpiresAt ?? null,
    updated_at: nowIso,
  };
  const res = await fetch(`${cfg.baseUrl}/rest/v1/billing_subscriptions`, {
    method: 'POST',
    headers: buildSupabaseHeaders(cfg.serviceKey, {
      Prefer: 'resolution=merge-duplicates',
    }),
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(
      `Supabase billing_subscriptions UPSERT failed (${res.status})`
    );
  }
}

/**
 * Strictly idempotent billing event processor.
 *
 * - Inserts `(provider, event_id)` into `billing_events` first.
 *   If already processed (unique conflict / empty ignore-duplicates return),
 *   immediately returns `{ applied: false, duplicate: true }` without
 *   touching `user_entitlements` (preventing double-crediting Voice Passes).
 * - Updates `billing_subscriptions` (for subscription events) and
 *   `user_entitlements` (incrementing `voice_pack_runs` on pass purchases,
 *   preserving `voice_pack_runs` on subscription upgrades/cancellations).
 * - Automatically falls back to an in-memory Map engine with identical
 *   idempotency guarantees when Supabase credentials are not configured.
 */
export async function applyBillingEventIdempotently(
  event: NormalizedBillingEvent,
  env: Record<string, string | undefined> = process.env
): Promise<ApplyBillingEventResult> {
  const nowIso = new Date().toISOString();
  const cfg = getSupabaseConfig(env);

  if (cfg) {
    // Step 1: Atomic idempotency claim in `billing_events (provider, event_id)`
    const claimRes = await fetch(`${cfg.baseUrl}/rest/v1/billing_events`, {
      method: 'POST',
      headers: buildSupabaseHeaders(cfg.serviceKey, {
        Prefer: 'resolution=ignore-duplicates,return=representation',
      }),
      body: JSON.stringify({
        provider: event.provider,
        event_id: event.eventId,
        event_type: event.rawEventType,
        user_id: event.userId,
        payload: event.payloadSummary ?? {},
        processed_at: nowIso,
      }),
      cache: 'no-store',
    });

    if (claimRes.status === 409) {
      const existing = await fetchSupabaseEntitlement(cfg, event.userId);
      return {
        applied: false,
        duplicate: true,
        storage: 'supabase',
        entitlement: existing,
      };
    }

    if (!claimRes.ok) {
      throw new Error(
        `Supabase billing_events INSERT failed (${claimRes.status})`
      );
    }

    const claimedRows = (await claimRes.json()) as unknown[];
    if (!Array.isArray(claimedRows) || claimedRows.length === 0) {
      const existing = await fetchSupabaseEntitlement(cfg, event.userId);
      return {
        applied: false,
        duplicate: true,
        storage: 'supabase',
        entitlement: existing,
      };
    }

    // Step 2: Sync `billing_subscriptions` if applicable
    if (event.subscriptionId) {
      await upsertSupabaseSubscription(cfg, event, nowIso);
    }

    // Step 3: Read-modify-write `user_entitlements`
    const existing = await fetchSupabaseEntitlement(cfg, event.userId);
    const next = computeNextEntitlement(existing, event, nowIso);
    const saved = await upsertSupabaseEntitlement(cfg, next);

    return {
      applied: true,
      duplicate: false,
      storage: 'supabase',
      entitlement: saved,
    };
  }

  // Local / test in-memory engine with identical idempotency semantics
  const dedupeKey = `${event.provider}:${event.eventId}`;
  if (memoryProcessedEvents.has(dedupeKey)) {
    return {
      applied: false,
      duplicate: true,
      storage: 'memory',
      entitlement: memoryEntitlements.get(event.userId) ?? null,
    };
  }

  memoryProcessedEvents.add(dedupeKey);

  if (event.subscriptionId) {
    memorySubscriptions.set(`${event.provider}:${event.subscriptionId}`, {
      provider: event.provider,
      subscriptionId: event.subscriptionId,
      userId: event.userId,
      status:
        event.subscriptionStatus ??
        (event.eventType === 'subscription_canceled' ? 'canceled' : 'active'),
      tier: event.tier ?? 'free',
      billingInterval: event.billingInterval ?? null,
      currentPeriodEnd: event.planExpiresAt ?? null,
      updatedAt: nowIso,
    });
  }

  const existing = memoryEntitlements.get(event.userId) ?? null;
  const next = computeNextEntitlement(existing, event, nowIso);
  memoryEntitlements.set(event.userId, next);

  return {
    applied: true,
    duplicate: false,
    storage: 'memory',
    entitlement: next,
  };
}

function isPlanExpired(planExpiresAt: string | null, nowMs: number): boolean {
  if (!planExpiresAt) return false;
  const parsedMs = Date.parse(planExpiresAt);
  if (!Number.isFinite(parsedMs)) return false;
  return parsedMs <= nowMs;
}

/**
 * Returns the effective entitlement snapshot for a user (or guest when
 * `userId` is `null`). Expired subscriptions automatically resolve to `'free'`
 * while retaining 100% of the user's `voicePackRuns`.
 */
export async function getEntitlementSnapshot(
  userId: string | null,
  env: Record<string, string | undefined> = process.env,
  nowMs: number = Date.now()
): Promise<EntitlementSnapshot> {
  if (!userId) {
    return {
      authenticated: false,
      userId: null,
      tier: 'guest',
      billingInterval: null,
      planExpiresAt: null,
      voicePackRuns: 0,
      quotas: getQuotaSpecForTier('guest'),
      updatedAt: null,
    };
  }

  let record: EntitlementRecord | null = null;
  const cfg = getSupabaseConfig(env);
  if (cfg) {
    try {
      record = await fetchSupabaseEntitlement(cfg, userId);
    } catch {
      // Graceful fallback to Free tier if cloud DB is temporarily unreachable
      record = null;
    }
  } else {
    record = memoryEntitlements.get(userId) ?? null;
  }

  const expired =
    record !== null &&
    record.tier !== 'free' &&
    isPlanExpired(record.planExpiresAt, nowMs);

  const effectiveTier: PlanTierId =
    !record || expired ? 'free' : record.tier;

  return {
    authenticated: true,
    userId,
    tier: effectiveTier,
    billingInterval: expired ? null : (record?.billingInterval ?? null),
    planExpiresAt: record?.planExpiresAt ?? null,
    voicePackRuns: record?.voicePackRuns ?? 0,
    quotas: getQuotaSpecForTier(effectiveTier),
    updatedAt: record?.updatedAt ?? null,
  };
}
