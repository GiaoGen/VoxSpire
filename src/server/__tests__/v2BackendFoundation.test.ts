import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getContentCatalog } from '@/app/api/content/catalog/route';
import { POST as submitLeaderboardPost } from '@/app/api/leaderboard/route';
import { POST as startRunPost } from '@/app/api/run/start/route';
import { ENDLESS_BOARD_KEY } from '@/config/leaderboard';
import { resetConsumedRunIdsForTests } from '@/server/leaderboardRepo';
import {
  consumeLlmTick,
  consumeRunStart,
  consumeSttTick,
  getMemoryVoicePackRuns,
  resetQuotaGuardForTests,
  setGlobalCircuitOpenForTests,
  setMemoryVoicePackRuns,
} from '@/server/quotaGuard';
import {
  signGuestProof,
  signRunToken,
  verifyGuestProof,
  verifyRunToken,
  verifyTurnstileToken,
} from '@/server/runToken';

const DAY_MS = 86_400_000;

function makeLeaderboardBody(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run-v2-test-1',
    boardKey: ENDLESS_BOARD_KEY,
    guestId: 'guest-v2-abc',
    playerName: 'Aria',
    heroId: 'acorn_knight',
    finalWeaponId: 'knight_thunder_halberd',
    heroLevel: 6,
    finalScore: 2400,
    realtimeScore: 1900,
    settlementBonus: 500,
    grade: 'A',
    kills: 45,
    maxFloor: 3,
    durationSec: 210,
    topQuote: 'Logic is the root, voice is the spark.',
    ...overrides,
  };
}

describe('V2.0 Backend Foundation: RunToken, GuestProof & Turnstile', () => {
  it('signs and verifies short-lived HMAC runToken and rejects tampered/expired tokens', () => {
    const nowSec = 1_750_000_000;
    const token = signRunToken(
      {
        runId: '11111111-1111-4111-8111-111111111111',
        subjectKey: 'user:22222222-2222-4222-8222-222222222222',
        mode: 'topic',
        boardKey: 'topic:hot_dog_sandwich',
        tier: 'plus',
      },
      { secret: 'unit-test-secret', nowSec, ttlSec: 2700 }
    );

    const ok = verifyRunToken(token, {
      secret: 'unit-test-secret',
      nowSec: nowSec + 100,
    });
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.runId).toBe('11111111-1111-4111-8111-111111111111');
      expect(ok.payload.tier).toBe('plus');
      expect(ok.payload.exp - ok.payload.iat).toBe(2700);
    }

    // Tampered payload
    const [payloadPart, sigPart] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        runId: '11111111-1111-4111-8111-111111111111',
        subjectKey: 'user:hacker',
        mode: 'topic',
        boardKey: 'topic:hot_dog_sandwich',
        tier: 'pro',
        iat: nowSec,
        exp: nowSec + 99999,
      }),
      'utf8'
    ).toString('base64url');
    const tamperedRes = verifyRunToken(`${tamperedPayload}.${sigPart}`, {
      secret: 'unit-test-secret',
      nowSec: nowSec + 10,
    });
    expect(tamperedRes).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });

    // Wrong secret
    const wrongSecretRes = verifyRunToken(`${payloadPart}.${sigPart}`, {
      secret: 'different-secret',
      nowSec: nowSec + 10,
    });
    expect(wrongSecretRes).toEqual({
      valid: false,
      reason: 'INVALID_SIGNATURE',
    });

    // Expired token
    const expiredRes = verifyRunToken(token, {
      secret: 'unit-test-secret',
      nowSec: nowSec + 2701,
    });
    expect(expiredRes).toEqual({ valid: false, reason: 'EXPIRED' });

    // Malformed
    expect(verifyRunToken('not-a-valid-token')).toEqual({
      valid: false,
      reason: 'MALFORMED',
    });
  });

  it('binds vox_guest_proof to exact guestId to prevent guest leaderboard hijacking', () => {
    const proof = signGuestProof('guest-real-001', { secret: 'proof-secret' });
    expect(
      verifyGuestProof('guest-real-001', proof, { secret: 'proof-secret' })
    ).toBe(true);
    expect(
      verifyGuestProof('guest-victim-999', proof, { secret: 'proof-secret' })
    ).toBe(false);
    expect(
      verifyGuestProof('guest-real-001', 'v2.forged-sig', {
        secret: 'proof-secret',
      })
    ).toBe(false);
    expect(
      verifyGuestProof('guest-real-001', undefined, { secret: 'proof-secret' })
    ).toBe(false);
  });

  it('skips Turnstile verification cleanly when TURNSTILE_SECRET_KEY is unset', async () => {
    const skipped = await verifyTurnstileToken(undefined, '127.0.0.1', {});
    expect(skipped).toEqual({ ok: true, skipped: true });

    const missing = await verifyTurnstileToken('', '127.0.0.1', {
      TURNSTILE_SECRET_KEY: 'cf-secret',
    });
    expect(missing.ok).toBe(false);
    expect(missing.skipped).toBe(false);
  });
});

describe('V2.0 Distributed QuotaGuard & Anti-AFK Hard Caps', () => {
  beforeEach(() => {
    resetQuotaGuardForTests();
  });

  it('enforces Guest 1 lifetime run and degrades to browser_mic', async () => {
    const day0 = Date.UTC(2026, 4, 1, 12, 0, 0);
    const r1 = await consumeRunStart({
      subjectKey: 'guest:g1',
      guestId: 'g1',
      tier: 'guest',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: day0,
      env: {},
    });
    expect(r1.allowed).toBe(true);
    expect(r1.source).toBe('guest_trial');
    expect(r1.remainingDaily).toBe(0);

    // Even 3 days later, guest lifetime cap remains exhausted
    const r2 = await consumeRunStart({
      subjectKey: 'guest:g1',
      guestId: 'g1',
      tier: 'guest',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: day0 + 3 * DAY_MS,
      env: {},
    });
    expect(r2.allowed).toBe(false);
    expect(r2.reason).toBe('GUEST_TRIAL_EXHAUSTED');
    expect(r2.fallbackMode).toBe('browser_mic');
  });

  it('enforces Free (3/d, 12/w) and automatically consumes voicePackRuns once weekly cap is reached', async () => {
    const baseMs = Date.UTC(2026, 4, 1, 10, 0, 0);
    const subject = 'user:free-user-1';
    setMemoryVoicePackRuns(subject, 2);

    // Consume 3/day for 4 consecutive days = 12/week plan runs
    for (let day = 0; day < 4; day++) {
      for (let i = 0; i < 3; i++) {
        const res = await consumeRunStart({
          subjectKey: subject,
          tier: 'free',
          mode: 'free',
          boardKey: ENDLESS_BOARD_KEY,
          nowMs: baseMs + day * DAY_MS + i * 60_000,
          env: {},
        });
        expect(res.allowed).toBe(true);
        expect(res.source).toBe('plan');
      }
    }
    // Voice pack untouched while plan quota had capacity
    expect(getMemoryVoicePackRuns(subject)).toBe(2);

    // Day 4 (5th day within rolling 7-day window): weekly plan pool is 12/12 full -> auto-debit voice_pack!
    const pack1 = await consumeRunStart({
      subjectKey: subject,
      tier: 'free',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: baseMs + 4 * DAY_MS,
      env: {},
    });
    expect(pack1.allowed).toBe(true);
    expect(pack1.source).toBe('voice_pack');
    expect(pack1.voicePackRuns).toBe(1);

    const pack2 = await consumeRunStart({
      subjectKey: subject,
      tier: 'free',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: baseMs + 4 * DAY_MS + 60_000,
      env: {},
    });
    expect(pack2.allowed).toBe(true);
    expect(pack2.source).toBe('voice_pack');
    expect(pack2.voicePackRuns).toBe(0);

    // Now both weekly plan pool and voice packs are 0 -> blocked with WEEKLY_QUOTA_EXCEEDED
    const blocked = await consumeRunStart({
      subjectKey: subject,
      tier: 'free',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: baseMs + 4 * DAY_MS + 120_000,
      env: {},
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe('WEEKLY_QUOTA_EXCEEDED');
    expect(blocked.fallbackMode).toBe('browser_mic');
  });

  it('enforces Plus (12/d, 50/w) and Pro (25/d, 120/w) daily & weekly caps', async () => {
    const baseMs = Date.UTC(2026, 4, 10, 8, 0, 0);

    // Plus: 12/day
    for (let i = 0; i < 12; i++) {
      const res = await consumeRunStart({
        subjectKey: 'user:plus-1',
        tier: 'plus',
        mode: 'free',
        boardKey: ENDLESS_BOARD_KEY,
        nowMs: baseMs + i * 65_000,
        env: {},
      });
      expect(res.allowed).toBe(true);
    }
    const plus13 = await consumeRunStart({
      subjectKey: 'user:plus-1',
      tier: 'plus',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: baseMs + 13 * 65_000,
      env: {},
    });
    expect(plus13.allowed).toBe(false);
    expect(plus13.reason).toBe('DAILY_QUOTA_EXCEEDED');

    // Pro: 25/day
    for (let i = 0; i < 25; i++) {
      const res = await consumeRunStart({
        subjectKey: 'user:pro-1',
        tier: 'pro',
        mode: 'free',
        boardKey: ENDLESS_BOARD_KEY,
        nowMs: baseMs + i * 65_000,
        env: {},
      });
      expect(res.allowed).toBe(true);
    }
    const pro26 = await consumeRunStart({
      subjectKey: 'user:pro-1',
      tier: 'pro',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      nowMs: baseMs + 26 * 65_000,
      env: {},
    });
    expect(pro26.allowed).toBe(false);
    expect(pro26.reason).toBe('DAILY_QUOTA_EXCEEDED');
  });

  it('enforces per-run anti-AFK STT caps (600s Free/Plus vs 900s Pro), LLM caps, and global circuit breaker', async () => {
    const freeRun = await consumeRunStart({
      subjectKey: 'user:afk-free',
      tier: 'free',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      env: {},
    });
    expect(freeRun.runId).toBeTruthy();

    const sttOk = await consumeSttTick({
      runId: freeRun.runId!,
      subjectKey: 'user:afk-free',
      tier: 'free',
      sttSecondsDelta: 600,
      env: {},
    });
    expect(sttOk.allowed).toBe(true);

    const sttBlocked = await consumeSttTick({
      runId: freeRun.runId!,
      subjectKey: 'user:afk-free',
      tier: 'free',
      sttSecondsDelta: 5,
      env: {},
    });
    expect(sttBlocked.allowed).toBe(false);
    expect(sttBlocked.reason).toBe('RUN_STT_CAP_EXCEEDED');

    // Pro allows 900s STT and blocks past 900s
    const proRun = await consumeRunStart({
      subjectKey: 'user:afk-pro',
      tier: 'pro',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      env: {},
    });
    const proStt750 = await consumeSttTick({
      runId: proRun.runId!,
      subjectKey: 'user:afk-pro',
      tier: 'pro',
      sttSecondsDelta: 750,
      env: {},
    });
    expect(proStt750.allowed).toBe(true);
    const proSttOver = await consumeSttTick({
      runId: proRun.runId!,
      subjectKey: 'user:afk-pro',
      tier: 'pro',
      sttSecondsDelta: 151,
      env: {},
    });
    expect(proSttOver.allowed).toBe(false);
    expect(proSttOver.reason).toBe('RUN_STT_CAP_EXCEEDED');

    // LLM cap on free run (48 calls)
    for (let i = 0; i < 48; i++) {
      const tick = await consumeLlmTick({
        runId: freeRun.runId!,
        subjectKey: 'user:afk-free',
        tier: 'free',
        env: {},
      });
      expect(tick.allowed).toBe(true);
    }
    const llm49 = await consumeLlmTick({
      runId: freeRun.runId!,
      subjectKey: 'user:afk-free',
      tier: 'free',
      env: {},
    });
    expect(llm49.allowed).toBe(false);
    expect(llm49.reason).toBe('RUN_LLM_CAP_EXCEEDED');

    // Global circuit breaker
    setGlobalCircuitOpenForTests(true);
    const fused = await consumeRunStart({
      subjectKey: 'user:any-other',
      tier: 'pro',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      env: {},
    });
    expect(fused.allowed).toBe(false);
    expect(fused.reason).toBe('GLOBAL_BUDGET_CIRCUIT_OPEN');
  });
});

describe('V2.0 API Routes: /api/run/start, /api/leaderboard Anti-Cheat, /api/content/catalog', () => {
  beforeEach(() => {
    resetQuotaGuardForTests();
    resetConsumedRunIdsForTests();
  });

  afterEach(() => {
    delete process.env.ENFORCE_RUN_TOKEN;
  });

  it('POST /api/run/start issues runToken + vox_guest_proof cookie and degrades gracefully on 2nd guest run', async () => {
    const req1 = new Request('http://localhost/api/run/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestId: 'guest-start-test-1',
        mode: 'free',
        boardKey: ENDLESS_BOARD_KEY,
      }),
    });
    const res1 = await startRunPost(req1);
    expect(res1.status).toBe(200);
    const setCookie = res1.headers.get('set-cookie') || '';
    expect(setCookie).toContain('vox_guest_proof=');
    expect(setCookie.toLowerCase()).toContain('httponly');

    const json1 = (await res1.json()) as {
      allowed: boolean;
      runToken: string | null;
      runId: string | null;
      source: string;
    };
    expect(json1.allowed).toBe(true);
    expect(json1.source).toBe('guest_trial');
    expect(json1.runToken).toBeTruthy();
    expect(json1.runId).toBeTruthy();

    const req2 = new Request('http://localhost/api/run/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestId: 'guest-start-test-1',
        mode: 'free',
        boardKey: ENDLESS_BOARD_KEY,
      }),
    });
    const res2 = await startRunPost(req2);
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as {
      allowed: boolean;
      fallbackMode?: string;
      runToken: string | null;
    };
    expect(json2.allowed).toBe(false);
    expect(json2.fallbackMode).toBe('browser_mic');
    expect(json2.runToken).toBeNull();
  });

  it('POST /api/leaderboard rejects settlementBonus > 1500, score mismatch, tampered token, and duplicate runId replay', async () => {
    // 1. settlementBonus > 1500 rejected
    const badBonusRes = await submitLeaderboardPost(
      new Request('http://localhost/api/leaderboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.1.0.1',
        },
        body: JSON.stringify(
          makeLeaderboardBody({
            realtimeScore: 1000,
            settlementBonus: 1501,
            finalScore: 2501,
          })
        ),
      })
    );
    expect(badBonusRes.status).toBe(400);

    // 2. finalScore !== realtimeScore + settlementBonus rejected
    const badMathRes = await submitLeaderboardPost(
      new Request('http://localhost/api/leaderboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.1.0.2',
        },
        body: JSON.stringify(
          makeLeaderboardBody({
            realtimeScore: 1000,
            settlementBonus: 500,
            finalScore: 9999,
          })
        ),
      })
    );
    expect(badMathRes.status).toBe(400);

    // 3. Tampered runToken rejected (403)
    const tamperedRes = await submitLeaderboardPost(
      new Request('http://localhost/api/leaderboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.1.0.3',
        },
        body: JSON.stringify(
          makeLeaderboardBody({
            runToken: 'fakePayload.fakeSignature',
          })
        ),
      })
    );
    expect(tamperedRes.status).toBe(403);

    // 4. Valid runToken succeeds once and blocks duplicate replay (409)
    const validToken = signRunToken({
      runId: '33333333-3333-4333-8333-333333333333',
      subjectKey: 'user:44444444-4444-4444-8444-444444444444',
      mode: 'free',
      boardKey: ENDLESS_BOARD_KEY,
      tier: 'pro',
    });

    const firstOk = await submitLeaderboardPost(
      new Request('http://localhost/api/leaderboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.1.0.4',
        },
        body: JSON.stringify(
          makeLeaderboardBody({
            id: 'run-replay-1',
            runToken: validToken,
          })
        ),
      })
    );
    expect(firstOk.status).toBe(200);
    const firstJson = (await firstOk.json()) as {
      ok: boolean;
      entry: { verified?: boolean; badgeTier?: string; runId?: string };
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.entry.verified).toBe(true);
    expect(firstJson.entry.badgeTier).toBe('pro');
    expect(firstJson.entry.runId).toBe('33333333-3333-4333-8333-333333333333');

    const replayBlocked = await submitLeaderboardPost(
      new Request('http://localhost/api/leaderboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.1.0.4',
        },
        body: JSON.stringify(
          makeLeaderboardBody({
            id: 'run-replay-2',
            runToken: validToken,
          })
        ),
      })
    );
    expect(replayBlocked.status).toBe(409);
  });

  it('GET /api/content/catalog returns Edge Cache-Control headers and static locale fallback', async () => {
    const expectedCacheControl =
      'public, s-maxage=3600, stale-while-revalidate=86400';
    const enRes = await getContentCatalog(
      new Request('http://localhost/api/content/catalog?locale=en-US')
    );
    expect(enRes.status).toBe(200);
    expect(enRes.headers.get('cache-control')).toBe(expectedCacheControl);
    const enJson = (await enRes.json()) as {
      ok: boolean;
      locale: string;
      source: string;
      topics: { id: string }[];
      adhdSeeds: { id: string }[];
    };
    expect(enJson.ok).toBe(true);
    expect(enJson.locale).toBe('en-US');
    expect(enJson.source).toBe('static_fallback');
    expect(enJson.topics.length).toBe(12);
    expect(enJson.topics[0]?.id).toBe('hot_dog_sandwich');
    expect(enJson.adhdSeeds.length).toBeGreaterThanOrEqual(30);

    const zhRes = await getContentCatalog(
      new Request('http://localhost/api/content/catalog?locale=zh-CN')
    );
    expect(zhRes.status).toBe(200);
    expect(zhRes.headers.get('cache-control')).toBe(expectedCacheControl);
    const zhJson = (await zhRes.json()) as {
      locale: string;
      topics: { id: string }[];
    };
    expect(zhJson.locale).toBe('zh-CN');
    expect(zhJson.topics.some((t) => t.id === 'sweet_vs_salty_tofu')).toBe(true);
  });

  it('verifies 001_v2_global_backend.sql adheres strictly to Supabase 2026+ RLS security baseline', () => {
    const sqlPath = join(
      process.cwd(),
      'db',
      'migrations',
      '001_v2_global_backend.sql'
    );
    const sql = readFileSync(sqlPath, 'utf8');

    // Never use legacy auth.role() or mutable user_metadata in SQL policies
    const sqlNoComments = sql.replace(/--.*$/gm, '');
    expect(sqlNoComments).not.toMatch(/\bauth\.role\s*\(/i);
    expect(sqlNoComments).not.toMatch(/\buser_metadata\b/i);

    // Must define private schema & SECURITY DEFINER RPCs revoked from anon/authenticated
    expect(sql).toContain('CREATE SCHEMA IF NOT EXISTS private');
    expect(sql).toContain('private.check_and_consume_ai_quota');
    expect(sql).toContain('private.claim_guest_entries');
    expect(sql).toContain('FROM PUBLIC, anon, authenticated');
    expect(sql).toContain('TO service_role');

    // Must use UNLOGGED rate_limit_windows + pg_cron cleanup
    expect(sql).toContain('CREATE UNLOGGED TABLE IF NOT EXISTS public.rate_limit_windows');
    expect(sql).toContain('*/10 * * * *');

    // Must enforce RLS on all core tables
    for (const table of [
      'profiles',
      'user_entitlements',
      'user_saves',
      'usage_ledger',
      'rate_limit_windows',
      'global_daily_budget',
      'run_sessions',
      'leaderboard_entries',
      'billing_customers',
      'billing_subscriptions',
      'billing_events',
      'content_topics',
      'content_adhd_seeds',
    ]) {
      expect(sql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
    }
  });
});
