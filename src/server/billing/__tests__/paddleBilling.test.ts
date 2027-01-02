import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyBillingEventIdempotently,
  getEntitlementSnapshot,
  resetInMemoryBillingStore,
} from '@/server/billing/entitlementStore';
import {
  mapPaddlePriceIdToProduct,
  parsePaddleWebhookEvent,
  resolvePaddlePriceId,
  verifyPaddleWebhookSignature,
} from '@/server/billing/paddle';
import { POST as webhookPost } from '@/app/api/billing/webhook/route';
import { POST as checkoutPost } from '@/app/api/billing/checkout/route';
import { GET as meGet } from '@/app/api/billing/me/route';

const TEST_SECRET = 'pdl_ntfset_test_super_secret_key_9f8e7d6c5b4a';

const TEST_PRICE_ENV: Record<string, string> = {
  PADDLE_PRICE_PLUS_MONTHLY: 'pri_plus_monthly_test',
  PADDLE_PRICE_PLUS_YEARLY: 'pri_plus_yearly_test',
  PADDLE_PRICE_PRO_MONTHLY: 'pri_pro_monthly_test',
  PADDLE_PRICE_PRO_YEARLY: 'pri_pro_yearly_test',
  PADDLE_PRICE_PASS_25: 'pri_pass_25_test',
  PADDLE_PRICE_PASS_60: 'pri_pass_60_test',
};

function signPaddlePayload(
  rawBody: string,
  secret: string,
  tsSec: number
): string {
  const h1 = createHmac('sha256', secret)
    .update(`${tsSec}:${rawBody}`, 'utf8')
    .digest('hex');
  return `ts=${tsSec};h1=${h1}`;
}

describe('Paddle Billing v2 — Signature Verification, Idempotency & Lifecycle', () => {
  const envSnapshot: Record<string, string | undefined> = {};
  const managedEnvKeys = [
    ...Object.keys(TEST_PRICE_ENV),
    'PADDLE_WEBHOOK_SECRET',
    'NEXT_PUBLIC_PADDLE_CLIENT_TOKEN',
    'NEXT_PUBLIC_PADDLE_ENV',
    'SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ];

  beforeEach(() => {
    resetInMemoryBillingStore();
    for (const key of managedEnvKeys) {
      envSnapshot[key] = process.env[key];
      delete process.env[key];
    }
    for (const [k, v] of Object.entries(TEST_PRICE_ENV)) {
      process.env[k] = v;
    }
    process.env.PADDLE_WEBHOOK_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    resetInMemoryBillingStore();
    for (const key of managedEnvKeys) {
      if (envSnapshot[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = envSnapshot[key];
      }
    }
  });

  describe('1. Paddle ts;h1 HMAC-SHA256 Webhook Signature Verification', () => {
    it('accepts a valid ts;h1 signature within the ±300s replay window', () => {
      const nowMs = 1_770_000_000_000;
      const tsSec = Math.floor(nowMs / 1000) - 42;
      const rawBody = JSON.stringify({
        event_id: 'evt_sig_valid_001',
        event_type: 'transaction.completed',
      });
      const header = signPaddlePayload(rawBody, TEST_SECRET, tsSec);

      expect(
        verifyPaddleWebhookSignature(rawBody, header, TEST_SECRET, nowMs)
      ).toBe(true);
    });

    it('supports multiple h1 signatures during webhook secret rotation', () => {
      const nowMs = 1_770_000_000_000;
      const tsSec = Math.floor(nowMs / 1000);
      const rawBody = '{"event_id":"evt_rot_001"}';
      const oldH1 = createHmac('sha256', 'old_rotated_secret')
        .update(`${tsSec}:${rawBody}`, 'utf8')
        .digest('hex');
      const newH1 = createHmac('sha256', TEST_SECRET)
        .update(`${tsSec}:${rawBody}`, 'utf8')
        .digest('hex');

      const header = `ts=${tsSec};h1=${oldH1};h1=${newH1}`;
      expect(
        verifyPaddleWebhookSignature(rawBody, header, TEST_SECRET, nowMs)
      ).toBe(true);
    });

    it('rejects a tampered body with false', () => {
      const nowMs = 1_770_000_000_000;
      const tsSec = Math.floor(nowMs / 1000);
      const originalBody = JSON.stringify({
        event_id: 'evt_tamper_001',
        data: { custom_data: { user_id: 'user_alice' } },
      });
      const header = signPaddlePayload(originalBody, TEST_SECRET, tsSec);
      const tamperedBody = originalBody.replace('user_alice', 'user_mallory');

      expect(
        verifyPaddleWebhookSignature(tamperedBody, header, TEST_SECRET, nowMs)
      ).toBe(false);
    });

    it('rejects signatures older than 5 minutes (> 300s) and missing headers', () => {
      const nowMs = 1_770_000_000_000;
      const expiredTsSec = Math.floor(nowMs / 1000) - 301;
      const rawBody = JSON.stringify({ event_id: 'evt_expired_001' });
      const expiredHeader = signPaddlePayload(
        rawBody,
        TEST_SECRET,
        expiredTsSec
      );

      expect(
        verifyPaddleWebhookSignature(rawBody, expiredHeader, TEST_SECRET, nowMs)
      ).toBe(false);
      expect(
        verifyPaddleWebhookSignature(rawBody, null, TEST_SECRET, nowMs)
      ).toBe(false);
      expect(
        verifyPaddleWebhookSignature(rawBody, 'ts=abc;h1=deadbeef', TEST_SECRET, nowMs)
      ).toBe(false);
    });
  });

  describe('2. Price ID Resolution & Reverse Mapping', () => {
    it('resolves and reverse-maps all subscription plans and voice pass packs', () => {
      expect(
        resolvePaddlePriceId({
          kind: 'subscription',
          tier: 'plus',
          interval: 'monthly',
        })
      ).toBe('pri_plus_monthly_test');
      expect(
        resolvePaddlePriceId({
          kind: 'subscription',
          tier: 'pro',
          interval: 'yearly',
        })
      ).toBe('pri_pro_yearly_test');
      expect(
        resolvePaddlePriceId({
          kind: 'voice_pass',
          packId: 'voice_pass_25',
        })
      ).toBe('pri_pass_25_test');

      expect(mapPaddlePriceIdToProduct('pri_plus_monthly_test')).toEqual({
        kind: 'subscription',
        tier: 'plus',
        interval: 'monthly',
        priceId: 'pri_plus_monthly_test',
      });
      expect(mapPaddlePriceIdToProduct('pri_pass_60_test')).toEqual({
        kind: 'voice_pass',
        packId: 'voice_pass_60',
        runs: 60,
        priceId: 'pri_pass_60_test',
      });
    });
  });

  describe('3. Strict Idempotency on Replayed Voice Pass Webhooks', () => {
    it('credits exactly 25 runs when the same transaction.completed (voice_pass_25) is delivered 3 times', async () => {
      const payload = {
        event_id: 'evt_txn_pass25_idempotent_001',
        event_type: 'transaction.completed',
        occurred_at: '2026-06-01T12:00:00.000Z',
        data: {
          id: 'txn_01hxyz25',
          customer_id: 'ctm_01alice',
          custom_data: { user_id: 'user_idempotent_1' },
          items: [
            {
              quantity: 1,
              price: { id: 'pri_pass_25_test' },
            },
          ],
        },
      };

      const event = parsePaddleWebhookEvent(payload);
      expect(event).not.toBeNull();
      expect(event?.eventType).toBe('voice_pass_purchased');
      expect(event?.packId).toBe('voice_pass_25');
      expect(event?.runsToAdd).toBe(25);

      const first = await applyBillingEventIdempotently(event!);
      const second = await applyBillingEventIdempotently(event!);
      const third = await applyBillingEventIdempotently(event!);

      expect(first.applied).toBe(true);
      expect(first.duplicate).toBe(false);
      expect(first.entitlement?.voicePackRuns).toBe(25);

      expect(second.applied).toBe(false);
      expect(second.duplicate).toBe(true);
      expect(second.entitlement?.voicePackRuns).toBe(25);

      expect(third.applied).toBe(false);
      expect(third.duplicate).toBe(true);
      expect(third.entitlement?.voicePackRuns).toBe(25);

      const snapshot = await getEntitlementSnapshot('user_idempotent_1');
      expect(snapshot.tier).toBe('free');
      expect(snapshot.voicePackRuns).toBe(25);
    });
  });

  describe('4. Full Subscription Lifecycle Preserves Purchased Voice Pass Runs', () => {
    it('Plus monthly -> Pro yearly -> buys voice_pass_60 -> cancels back to Free while keeping all 60 runs', async () => {
      const userId = 'user_lifecycle_pro';
      const futurePlusExpiry = '2029-07-01T00:00:00.000Z';
      const futureProExpiry = '2030-06-01T00:00:00.000Z';

      // Step A: Activate Plus Monthly
      const plusActivated = parsePaddleWebhookEvent({
        event_id: 'evt_sub_01_plus_active',
        event_type: 'subscription.activated',
        occurred_at: '2026-06-01T00:00:00.000Z',
        data: {
          id: 'sub_01lifecycle',
          status: 'active',
          customer_id: 'ctm_lifecycle',
          custom_data: { user_id: userId },
          current_billing_period: { ends_at: futurePlusExpiry },
          items: [{ quantity: 1, price: { id: 'pri_plus_monthly_test' } }],
        },
      });
      expect(plusActivated?.eventType).toBe('subscription_activated');
      expect(plusActivated?.tier).toBe('plus');
      expect(plusActivated?.billingInterval).toBe('monthly');

      const r1 = await applyBillingEventIdempotently(plusActivated!);
      expect(r1.applied).toBe(true);
      expect(r1.entitlement?.tier).toBe('plus');
      expect(r1.entitlement?.billingInterval).toBe('monthly');

      // Step B: Upgrade to Pro Yearly
      const proUpgraded = parsePaddleWebhookEvent({
        event_id: 'evt_sub_02_pro_yearly',
        event_type: 'subscription.updated',
        occurred_at: '2026-06-10T00:00:00.000Z',
        data: {
          id: 'sub_01lifecycle',
          status: 'active',
          customer_id: 'ctm_lifecycle',
          custom_data: { user_id: userId },
          current_billing_period: { ends_at: futureProExpiry },
          items: [{ quantity: 1, price: { id: 'pri_pro_yearly_test' } }],
        },
      });
      expect(proUpgraded?.eventType).toBe('subscription_updated');
      expect(proUpgraded?.tier).toBe('pro');
      expect(proUpgraded?.billingInterval).toBe('yearly');

      const r2 = await applyBillingEventIdempotently(proUpgraded!);
      expect(r2.applied).toBe(true);
      expect(r2.entitlement?.tier).toBe('pro');
      expect(r2.entitlement?.billingInterval).toBe('yearly');

      // Step C: Purchase 60-Run AI Voice Pass while on Pro
      const pass60Event = parsePaddleWebhookEvent({
        event_id: 'evt_txn_03_pass_60',
        event_type: 'transaction.completed',
        occurred_at: '2026-06-15T00:00:00.000Z',
        data: {
          id: 'txn_03pass60',
          customer_id: 'ctm_lifecycle',
          custom_data: { user_id: userId },
          items: [{ quantity: 1, price: { id: 'pri_pass_60_test' } }],
        },
      });
      const r3 = await applyBillingEventIdempotently(pass60Event!);
      expect(r3.applied).toBe(true);
      expect(r3.entitlement?.tier).toBe('pro');
      expect(r3.entitlement?.voicePackRuns).toBe(60);

      // Step D: Subscription canceled -> falls back to Free, but 60 Voice Pass runs are 100% preserved!
      const canceledEvent = parsePaddleWebhookEvent({
        event_id: 'evt_sub_04_canceled',
        event_type: 'subscription.canceled',
        occurred_at: '2027-06-01T00:00:00.000Z',
        data: {
          id: 'sub_01lifecycle',
          status: 'canceled',
          customer_id: 'ctm_lifecycle',
          custom_data: { user_id: userId },
          canceled_at: '2027-06-01T00:00:00.000Z',
          items: [{ quantity: 1, price: { id: 'pri_pro_yearly_test' } }],
        },
      });
      expect(canceledEvent?.eventType).toBe('subscription_canceled');
      expect(canceledEvent?.tier).toBe('free');

      const r4 = await applyBillingEventIdempotently(canceledEvent!);
      expect(r4.applied).toBe(true);
      expect(r4.entitlement?.tier).toBe('free');
      expect(r4.entitlement?.billingInterval).toBeNull();
      expect(r4.entitlement?.voicePackRuns).toBe(60);

      const finalSnapshot = await getEntitlementSnapshot(userId);
      expect(finalSnapshot.authenticated).toBe(true);
      expect(finalSnapshot.tier).toBe('free');
      expect(finalSnapshot.voicePackRuns).toBe(60);
      expect(finalSnapshot.quotas.dailyRuns).toBe(3);
      expect(finalSnapshot.quotas.weeklyRuns).toBe(12);
    });
  });

  describe('5. HTTP API Routes (/api/billing/webhook, /checkout, /me)', () => {
    it('POST /api/billing/webhook returns 401 for invalid signature and 200 for valid signature (including idempotent replay)', async () => {
      const payload = {
        event_id: 'evt_http_webhook_001',
        event_type: 'transaction.completed',
        occurred_at: new Date().toISOString(),
        data: {
          id: 'txn_http_001',
          customer_id: 'ctm_http_001',
          custom_data: { user_id: 'user_http_1' },
          items: [{ quantity: 1, price: { id: 'pri_pass_25_test' } }],
        },
      };
      const rawBody = JSON.stringify(payload);

      // Invalid signature -> 401
      const badReq = new Request('http://localhost:3000/api/billing/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Paddle-Signature': 'ts=1770000000;h1=' + '0'.repeat(64),
        },
        body: rawBody,
      });
      const badRes = await webhookPost(badReq);
      expect(badRes.status).toBe(401);
      const badJson = (await badRes.json()) as { ok: boolean; error: string };
      expect(badJson.ok).toBe(false);
      expect(badJson.error).toBe('INVALID_SIGNATURE');

      // Valid signature -> 200 applied: true
      const nowSec = Math.floor(Date.now() / 1000);
      const validSig = signPaddlePayload(rawBody, TEST_SECRET, nowSec);
      const goodReq = new Request('http://localhost:3000/api/billing/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Paddle-Signature': validSig,
        },
        body: rawBody,
      });
      const goodRes = await webhookPost(goodReq);
      expect(goodRes.status).toBe(200);
      const goodJson = (await goodRes.json()) as {
        ok: boolean;
        applied: boolean;
        duplicate: boolean;
      };
      expect(goodJson.ok).toBe(true);
      expect(goodJson.applied).toBe(true);
      expect(goodJson.duplicate).toBe(false);

      // Replayed valid webhook -> 200 applied: false, duplicate: true
      const replayReq = new Request(
        'http://localhost:3000/api/billing/webhook',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Paddle-Signature': validSig,
          },
          body: rawBody,
        }
      );
      const replayRes = await webhookPost(replayReq);
      expect(replayRes.status).toBe(200);
      const replayJson = (await replayRes.json()) as {
        ok: boolean;
        applied: boolean;
        duplicate: boolean;
      };
      expect(replayJson.ok).toBe(true);
      expect(replayJson.applied).toBe(false);
      expect(replayJson.duplicate).toBe(true);

      const snapshot = await getEntitlementSnapshot('user_http_1');
      expect(snapshot.voicePackRuns).toBe(25);
    });

    it('POST /api/billing/checkout gracefully returns BILLING_NOT_CONFIGURED when client token is absent, and ready: true when configured', async () => {
      const req1 = new Request('http://localhost:3000/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'subscription',
          tier: 'plus',
          interval: 'yearly',
          userId: 'user_checkout_1',
          email: 'player@voxspire.app',
        }),
      });
      const res1 = await checkoutPost(req1);
      expect(res1.status).toBe(200);
      const json1 = (await res1.json()) as {
        ok: boolean;
        ready: boolean;
        reason?: string;
        provider: string;
        environment: string;
      };
      expect(json1.ok).toBe(true);
      expect(json1.ready).toBe(false);
      expect(json1.reason).toBe('BILLING_NOT_CONFIGURED');
      expect(json1.provider).toBe('paddle');
      expect(json1.environment).toBe('sandbox');

      // Configure Paddle client token + production env
      process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = 'live_client_token_123';
      process.env.NEXT_PUBLIC_PADDLE_ENV = 'production';

      const req2 = new Request('http://localhost:3000/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'voice_pass',
          packId: 'voice_pass_60',
          userId: 'user_checkout_1',
        }),
      });
      const res2 = await checkoutPost(req2);
      expect(res2.status).toBe(200);
      const json2 = (await res2.json()) as {
        ok: boolean;
        ready: boolean;
        environment: string;
        priceId: string;
        customData: Record<string, string>;
      };
      expect(json2.ok).toBe(true);
      expect(json2.ready).toBe(true);
      expect(json2.environment).toBe('production');
      expect(json2.priceId).toBe('pri_pass_60_test');
      expect(json2.customData.user_id).toBe('user_checkout_1');
      expect(json2.customData.pack_id).toBe('voice_pass_60');
    });

    it('GET /api/billing/me returns guest entitlement snapshot, Paddle config status, and plan overview', async () => {
      const req = new Request('http://localhost:3000/api/billing/me', {
        method: 'GET',
      });
      const res = await meGet(req);
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        ok: boolean;
        isPaddleConfigured: boolean;
        entitlement: { authenticated: boolean; tier: string; quotas: { dailyRuns: number } };
        plans: Array<{ id: string }>;
        voicePasses: Array<{ id: string; runs: number }>;
      };
      expect(json.ok).toBe(true);
      expect(json.isPaddleConfigured).toBe(false);
      expect(json.entitlement.authenticated).toBe(false);
      expect(json.entitlement.tier).toBe('guest');
      expect(json.entitlement.quotas.dailyRuns).toBe(1);
      expect(json.plans.map((p) => p.id)).toEqual(['free', 'plus', 'pro']);
      expect(json.voicePasses.map((p) => p.id)).toEqual([
        'voice_pass_25',
        'voice_pass_60',
      ]);
    });
  });
});
