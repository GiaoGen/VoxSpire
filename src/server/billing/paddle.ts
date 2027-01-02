import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  SUBSCRIPTION_PLANS,
  VOICE_PASS_PACKS,
  getVoicePassById,
  type BillingInterval,
  type PaidPlanTierId,
} from '@/config/plans';
import type {
  BillingProviderAdapter,
  CheckoutItemRequest,
  MappedPaddleProduct,
  NormalizedBillingEvent,
  PaddleEnvironment,
} from './types';

/** Default replay-protection tolerance for Paddle `ts` header (±5 minutes). */
export const PADDLE_SIGNATURE_TOLERANCE_SEC = 300;

const HEX_SHA256_RE = /^[0-9a-fA-F]{64}$/;
const UNIX_SECONDS_RE = /^\d{1,15}$/;

interface ParsedPaddleSignature {
  ts: string;
  signatures: string[];
}

function parsePaddleSignatureHeader(
  header: string | null | undefined
): ParsedPaddleSignature | null {
  if (!header || typeof header !== 'string') return null;

  let ts: string | null = null;
  const signatures: string[] = [];

  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (!value) continue;

    if (key === 'ts') {
      if (ts !== null) return null; // duplicate ts is ambiguous/malformed
      ts = value;
    } else if (key === 'h1') {
      signatures.push(value);
    }
  }

  if (!ts || !UNIX_SECONDS_RE.test(ts) || signatures.length === 0) {
    return null;
  }

  return { ts, signatures };
}

/**
 * Financial-grade Paddle Billing v2 webhook signature verification.
 *
 * - Parses `Paddle-Signature: ts=<unix_seconds>;h1=<hex_hmac>` (supports
 *   multiple `h1` entries during secret rotation).
 * - Rejects timestamps outside the replay window (`±toleranceSec`, default ±300s).
 * - Computes `HMAC-SHA256(secret, "${ts}:${rawBody}")` and compares decoded
 *   32-byte digests with `crypto.timingSafeEqual` (constant-time, no `===`).
 */
export function verifyPaddleWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  nowMs: number = Date.now(),
  toleranceSec: number = PADDLE_SIGNATURE_TOLERANCE_SEC
): boolean {
  if (typeof rawBody !== 'string' || !secret || !signatureHeader) {
    return false;
  }

  const parsed = parsePaddleSignatureHeader(signatureHeader);
  if (!parsed) return false;

  const tsSec = Number.parseInt(parsed.ts, 10);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(tsSec) || !Number.isFinite(nowSec)) {
    return false;
  }

  if (Math.abs(nowSec - tsSec) > toleranceSec) {
    return false;
  }

  const signedPayload = `${parsed.ts}:${rawBody}`;
  const expectedDigest = createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest();

  for (const h1 of parsed.signatures) {
    if (!HEX_SHA256_RE.test(h1)) continue;
    const candidateDigest = Buffer.from(h1, 'hex');
    if (
      candidateDigest.length === expectedDigest.length &&
      timingSafeEqual(candidateDigest, expectedDigest)
    ) {
      return true;
    }
  }

  return false;
}

export function getPaddleEnvironment(
  env: Record<string, string | undefined> = process.env
): PaddleEnvironment {
  const raw = (env.NEXT_PUBLIC_PADDLE_ENV || env.PADDLE_ENV || '')
    .trim()
    .toLowerCase();
  return raw === 'production' ? 'production' : 'sandbox';
}

export function getPaddleClientToken(
  env: Record<string, string | undefined> = process.env
): string | null {
  const token = (env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN || '').trim();
  return token || null;
}

export function isPaddleConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(getPaddleClientToken(env));
}

/**
 * Resolves the configured Paddle Price ID from environment variables for a
 * subscription plan (`plus` | `pro`, `monthly` | `yearly`) or one-time
 * AI Voice Pass (`voice_pass_25` | `voice_pass_60`).
 */
export function resolvePaddlePriceId(
  item: CheckoutItemRequest,
  env: Record<string, string | undefined> = process.env
): string | null {
  if (item.kind === 'subscription') {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === item.tier);
    if (!plan) return null;
    const envKey =
      item.interval === 'yearly'
        ? plan.paddleYearlyEnvKey
        : plan.paddleMonthlyEnvKey;
    if (!envKey) return null;
    const val = (env[envKey] || '').trim();
    return val || null;
  }

  const pack = getVoicePassById(item.packId);
  if (!pack) return null;
  const val = (env[pack.paddleEnvKey] || '').trim();
  return val || null;
}

/**
 * Reverse-maps a Paddle Price ID back to our internal subscription tier/interval
 * or AI Voice Pass pack specification.
 */
export function mapPaddlePriceIdToProduct(
  priceId: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): MappedPaddleProduct | null {
  const normalized = (priceId || '').trim();
  if (!normalized) return null;

  for (const plan of SUBSCRIPTION_PLANS) {
    if (plan.id === 'free') continue;
    const tier: PaidPlanTierId = plan.id;
    if (
      plan.paddleMonthlyEnvKey &&
      (env[plan.paddleMonthlyEnvKey] || '').trim() === normalized
    ) {
      return {
        kind: 'subscription',
        tier,
        interval: 'monthly',
        priceId: normalized,
      };
    }
    if (
      plan.paddleYearlyEnvKey &&
      (env[plan.paddleYearlyEnvKey] || '').trim() === normalized
    ) {
      return {
        kind: 'subscription',
        tier,
        interval: 'yearly',
        priceId: normalized,
      };
    }
  }

  for (const pack of VOICE_PASS_PACKS) {
    if ((env[pack.paddleEnvKey] || '').trim() === normalized) {
      return {
        kind: 'voice_pass',
        packId: pack.id,
        runs: pack.runs,
        priceId: normalized,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Paddle Webhook Payload Parsing
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(
  obj: Record<string, unknown> | undefined,
  key: string
): string | null {
  if (!obj) return null;
  const val = obj[key];
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed || null;
  }
  return null;
}

function extractUserId(data: Record<string, unknown>): string | null {
  const customData = isRecord(data.custom_data) ? data.custom_data : undefined;
  return (
    readString(customData, 'user_id') ??
    readString(customData, 'userId') ??
    readString(customData, 'uid') ??
    null
  );
}

interface ExtractedItem {
  priceId: string;
  quantity: number;
}

function extractPaddleItems(data: Record<string, unknown>): ExtractedItem[] {
  const rawItems = data.items;
  if (!Array.isArray(rawItems)) return [];

  const result: ExtractedItem[] = [];
  for (const item of rawItems) {
    if (!isRecord(item)) continue;
    const priceObj = isRecord(item.price) ? item.price : undefined;
    const priceId =
      readString(priceObj, 'id') ?? readString(item, 'price_id') ?? null;
    if (!priceId) continue;

    const rawQty = item.quantity;
    const quantity =
      typeof rawQty === 'number' && Number.isFinite(rawQty) && rawQty >= 1
        ? Math.floor(rawQty)
        : 1;
    result.push({ priceId, quantity });
  }
  return result;
}

function extractBillingInterval(
  data: Record<string, unknown>
): BillingInterval | null {
  const billingCycle = isRecord(data.billing_cycle)
    ? data.billing_cycle
    : undefined;
  const rawInterval = readString(billingCycle, 'interval')?.toLowerCase();
  if (rawInterval === 'year' || rawInterval === 'yearly') return 'yearly';
  if (rawInterval === 'month' || rawInterval === 'monthly') return 'monthly';

  const customData = isRecord(data.custom_data) ? data.custom_data : undefined;
  const customInterval = readString(customData, 'interval')?.toLowerCase();
  if (customInterval === 'yearly' || customInterval === 'year') return 'yearly';
  if (customInterval === 'monthly' || customInterval === 'month') {
    return 'monthly';
  }
  return null;
}

function extractPlanExpiresAt(data: Record<string, unknown>): string | null {
  const period = isRecord(data.current_billing_period)
    ? data.current_billing_period
    : undefined;
  const scheduledChange = isRecord(data.scheduled_change)
    ? data.scheduled_change
    : undefined;
  return (
    readString(period, 'ends_at') ??
    readString(data, 'next_billed_at') ??
    readString(scheduledChange, 'effective_at') ??
    readString(data, 'canceled_at') ??
    null
  );
}

function extractFallbackPaidTier(
  data: Record<string, unknown>
): PaidPlanTierId | null {
  const customData = isRecord(data.custom_data) ? data.custom_data : undefined;
  const rawTier = readString(customData, 'tier')?.toLowerCase();
  if (rawTier === 'plus' || rawTier === 'pro') return rawTier;
  return null;
}

/**
 * Parses a Paddle Billing v2 webhook JSON payload into our provider-agnostic
 * `NormalizedBillingEvent`. Returns `null` for unhandled or unattributable
 * events (e.g. `customer.created`, subscription renewal `transaction.completed`).
 */
export function parsePaddleWebhookEvent(
  payload: unknown,
  env: Record<string, string | undefined> = process.env
): NormalizedBillingEvent | null {
  if (!isRecord(payload)) return null;

  const eventId = readString(payload, 'event_id');
  const rawEventType = readString(payload, 'event_type');
  const data = isRecord(payload.data) ? payload.data : null;

  if (!eventId || !rawEventType || !data) {
    return null;
  }

  const userId = extractUserId(data);
  if (!userId) {
    return null;
  }

  const occurredAt =
    readString(payload, 'occurred_at') ?? new Date().toISOString();
  const customerId = readString(data, 'customer_id');
  const items = extractPaddleItems(data);
  const firstPriceId = items[0]?.priceId ?? null;
  const status = readString(data, 'status') ?? undefined;

  if (
    rawEventType === 'subscription.activated' ||
    rawEventType === 'subscription.created' ||
    rawEventType === 'subscription.updated'
  ) {
    const subscriptionId = readString(data, 'id');

    // If an update explicitly marks the subscription canceled/past_due,
    // handle it via the graceful downgrade path (preserving voicePackRuns).
    if (status === 'canceled' || status === 'past_due') {
      return {
        provider: 'paddle',
        eventId,
        eventType: 'subscription_canceled',
        rawEventType,
        occurredAt,
        userId,
        customerId,
        subscriptionId,
        transactionId: null,
        priceId: firstPriceId,
        tier: 'free',
        billingInterval: null,
        planExpiresAt: extractPlanExpiresAt(data),
        subscriptionStatus: status,
        payloadSummary: {
          subscriptionId,
          status,
          priceId: firstPriceId,
        },
      };
    }

    let mappedSub: Extract<
      MappedPaddleProduct,
      { kind: 'subscription' }
    > | null = null;
    for (const item of items) {
      const mapped = mapPaddlePriceIdToProduct(item.priceId, env);
      if (mapped && mapped.kind === 'subscription') {
        mappedSub = mapped;
        break;
      }
    }

    const tier = mappedSub?.tier ?? extractFallbackPaidTier(data);
    if (!tier) return null;

    const billingInterval =
      mappedSub?.interval ?? extractBillingInterval(data) ?? 'monthly';

    return {
      provider: 'paddle',
      eventId,
      eventType:
        rawEventType === 'subscription.updated'
          ? 'subscription_updated'
          : 'subscription_activated',
      rawEventType,
      occurredAt,
      userId,
      customerId,
      subscriptionId,
      transactionId: null,
      priceId: mappedSub?.priceId ?? firstPriceId,
      tier,
      billingInterval,
      planExpiresAt: extractPlanExpiresAt(data),
      subscriptionStatus: status ?? 'active',
      payloadSummary: {
        subscriptionId,
        tier,
        billingInterval,
        priceId: mappedSub?.priceId ?? firstPriceId,
      },
    };
  }

  if (
    rawEventType === 'subscription.canceled' ||
    rawEventType === 'subscription.past_due'
  ) {
    const subscriptionId = readString(data, 'id');
    return {
      provider: 'paddle',
      eventId,
      eventType: 'subscription_canceled',
      rawEventType,
      occurredAt,
      userId,
      customerId,
      subscriptionId,
      transactionId: null,
      priceId: firstPriceId,
      tier: 'free',
      billingInterval: null,
      planExpiresAt: extractPlanExpiresAt(data),
      subscriptionStatus:
        status ??
        (rawEventType === 'subscription.past_due' ? 'past_due' : 'canceled'),
      payloadSummary: {
        subscriptionId,
        status: status ?? rawEventType,
        priceId: firstPriceId,
      },
    };
  }

  if (rawEventType === 'transaction.completed') {
    const transactionId = readString(data, 'id');
    let matchedPack: Extract<
      MappedPaddleProduct,
      { kind: 'voice_pass' }
    > | null = null;
    let totalRunsToAdd = 0;

    for (const item of items) {
      const mapped = mapPaddlePriceIdToProduct(item.priceId, env);
      if (mapped && mapped.kind === 'voice_pass') {
        matchedPack = matchedPack ?? mapped;
        totalRunsToAdd += mapped.runs * item.quantity;
      }
    }

    // Fallback: allow custom_data.pack_id if price ID env vars were not mapped
    // in a sandbox test payload, while still strictly validating against VOICE_PASS_PACKS.
    if (!matchedPack) {
      const customData = isRecord(data.custom_data)
        ? data.custom_data
        : undefined;
      const customPackId =
        readString(customData, 'pack_id') ?? readString(customData, 'packId');
      const spec = customPackId ? getVoicePassById(customPackId) : undefined;
      if (spec) {
        const qty = items[0]?.quantity ?? 1;
        matchedPack = {
          kind: 'voice_pass',
          packId: spec.id,
          runs: spec.runs,
          priceId: firstPriceId ?? spec.id,
        };
        totalRunsToAdd = spec.runs * qty;
      }
    }

    if (!matchedPack || totalRunsToAdd <= 0) {
      // Non-pass transaction (e.g. subscription renewal); ignore here.
      return null;
    }

    return {
      provider: 'paddle',
      eventId,
      eventType: 'voice_pass_purchased',
      rawEventType,
      occurredAt,
      userId,
      customerId,
      subscriptionId: readString(data, 'subscription_id'),
      transactionId,
      priceId: matchedPack.priceId,
      packId: matchedPack.packId,
      runsToAdd: totalRunsToAdd,
      payloadSummary: {
        transactionId,
        packId: matchedPack.packId,
        runsToAdd: totalRunsToAdd,
        priceId: matchedPack.priceId,
      },
    };
  }

  return null;
}

export const paddleBillingAdapter: BillingProviderAdapter = {
  provider: 'paddle',
  verifyWebhookSignature: verifyPaddleWebhookSignature,
  parseWebhookEvent: parsePaddleWebhookEvent,
};
