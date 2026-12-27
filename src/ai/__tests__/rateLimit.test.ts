import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkRateLimit,
  getClientIp,
  resetRateLimitsForTests,
} from '@/ai/rateLimit';

describe('rateLimit', () => {
  const originalEnv = {
    STT_RATE_LIMIT_PER_MIN: process.env.STT_RATE_LIMIT_PER_MIN,
    LLM_RATE_LIMIT_PER_MIN: process.env.LLM_RATE_LIMIT_PER_MIN,
    DAILY_AI_BUDGET_CALLS: process.env.DAILY_AI_BUDGET_CALLS,
  };

  beforeEach(() => {
    resetRateLimitsForTests();
    process.env.STT_RATE_LIMIT_PER_MIN = '3';
    process.env.LLM_RATE_LIMIT_PER_MIN = '2';
    process.env.DAILY_AI_BUDGET_CALLS = '5';
  });

  afterEach(() => {
    resetRateLimitsForTests();
    if (originalEnv.STT_RATE_LIMIT_PER_MIN === undefined) {
      delete process.env.STT_RATE_LIMIT_PER_MIN;
    } else {
      process.env.STT_RATE_LIMIT_PER_MIN = originalEnv.STT_RATE_LIMIT_PER_MIN;
    }

    if (originalEnv.LLM_RATE_LIMIT_PER_MIN === undefined) {
      delete process.env.LLM_RATE_LIMIT_PER_MIN;
    } else {
      process.env.LLM_RATE_LIMIT_PER_MIN = originalEnv.LLM_RATE_LIMIT_PER_MIN;
    }

    if (originalEnv.DAILY_AI_BUDGET_CALLS === undefined) {
      delete process.env.DAILY_AI_BUDGET_CALLS;
    } else {
      process.env.DAILY_AI_BUDGET_CALLS = originalEnv.DAILY_AI_BUDGET_CALLS;
    }
  });

  it('extracts client IP from x-forwarded-for, x-real-ip, or falls back to local', () => {
    const reqForwarded = new Request('http://localhost/api/stt', {
      headers: { 'x-forwarded-for': ' 203.0.113.42 , 10.0.0.1 ' },
    });
    expect(getClientIp(reqForwarded)).toBe('203.0.113.42');

    const reqRealIp = new Request('http://localhost/api/stt', {
      headers: { 'x-real-ip': '198.51.100.7' },
    });
    expect(getClientIp(reqRealIp)).toBe('198.51.100.7');

    const reqLocal = new Request('http://localhost/api/stt');
    expect(getClientIp(reqLocal)).toBe('local');
  });

  it('enforces per-IP 60s sliding window and expires old entries after 60s', () => {
    const baseMs = Date.UTC(2026, 0, 1, 12, 0, 0);
    process.env.DAILY_AI_BUDGET_CALLS = '100';

    expect(checkRateLimit('stt', '1.1.1.1', { nowMs: baseMs })).toEqual({
      allowed: true,
      retryAfterSec: 0,
      remaining: 2,
    });
    expect(
      checkRateLimit('stt', '1.1.1.1', { nowMs: baseMs + 10_000 })
    ).toEqual({
      allowed: true,
      retryAfterSec: 0,
      remaining: 1,
    });
    expect(
      checkRateLimit('stt', '1.1.1.1', { nowMs: baseMs + 20_000 })
    ).toEqual({
      allowed: true,
      retryAfterSec: 0,
      remaining: 0,
    });

    // 4th request at +30s is blocked; oldest timestamp was at baseMs so 30s left
    const blocked = checkRateLimit('stt', '1.1.1.1', {
      nowMs: baseMs + 30_000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe('RATE_LIMITED');
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBe(30);

    // Different IP is unaffected
    const otherIp = checkRateLimit('stt', '2.2.2.2', {
      nowMs: baseMs + 30_000,
    });
    expect(otherIp.allowed).toBe(true);
    expect(otherIp.remaining).toBe(2);

    // At +60_000ms, the first timestamp (baseMs) expires so 1 slot opens
    const afterExpiry = checkRateLimit('stt', '1.1.1.1', {
      nowMs: baseMs + 60_000,
    });
    expect(afterExpiry.allowed).toBe(true);
    expect(afterExpiry.remaining).toBe(0);

    // Immediately after, it is full again until baseMs + 70_000
    const blockedAgain = checkRateLimit('stt', '1.1.1.1', {
      nowMs: baseMs + 60_500,
    });
    expect(blockedAgain.allowed).toBe(false);
    expect(blockedAgain.reason).toBe('RATE_LIMITED');
    expect(blockedAgain.retryAfterSec).toBe(10);
  });

  it('maintains separate rate limit buckets for stt and llm', () => {
    const baseMs = Date.UTC(2026, 0, 1, 12, 0, 0);
    process.env.DAILY_AI_BUDGET_CALLS = '100';

    // Exhaust STT bucket (limit 3)
    expect(checkRateLimit('stt', '9.9.9.9', { nowMs: baseMs }).allowed).toBe(
      true
    );
    expect(checkRateLimit('stt', '9.9.9.9', { nowMs: baseMs }).allowed).toBe(
      true
    );
    expect(checkRateLimit('stt', '9.9.9.9', { nowMs: baseMs }).allowed).toBe(
      true
    );
    expect(checkRateLimit('stt', '9.9.9.9', { nowMs: baseMs }).allowed).toBe(
      false
    );

    // LLM bucket (limit 2) for the same IP is still completely open
    const llm1 = checkRateLimit('llm', '9.9.9.9', { nowMs: baseMs });
    expect(llm1.allowed).toBe(true);
    expect(llm1.remaining).toBe(1);

    const llm2 = checkRateLimit('llm', '9.9.9.9', { nowMs: baseMs });
    expect(llm2.allowed).toBe(true);
    expect(llm2.remaining).toBe(0);

    const llm3 = checkRateLimit('llm', '9.9.9.9', { nowMs: baseMs });
    expect(llm3.allowed).toBe(false);
    expect(llm3.reason).toBe('RATE_LIMITED');
  });

  it('blocks non-BYOK requests when daily global budget is exceeded, while BYOK still passes under IP limit', () => {
    const baseMs = Date.UTC(2026, 0, 1, 23, 59, 0);
    process.env.STT_RATE_LIMIT_PER_MIN = '10';
    process.env.LLM_RATE_LIMIT_PER_MIN = '10';
    process.env.DAILY_AI_BUDGET_CALLS = '3';

    // BYOK calls do not consume the daily global budget
    expect(
      checkRateLimit('stt', 'byok-user', { isByok: true, nowMs: baseMs })
        .allowed
    ).toBe(true);
    expect(
      checkRateLimit('llm', 'byok-user', { isByok: true, nowMs: baseMs })
        .allowed
    ).toBe(true);

    // 3 non-BYOK calls across buckets exhaust the global daily budget
    expect(checkRateLimit('stt', 'ip-a', { nowMs: baseMs }).allowed).toBe(true);
    expect(checkRateLimit('llm', 'ip-b', { nowMs: baseMs }).allowed).toBe(true);
    expect(checkRateLimit('stt', 'ip-c', { nowMs: baseMs }).allowed).toBe(true);

    // 4th non-BYOK call is blocked by daily budget fuse
    const blockedNonByok = checkRateLimit('stt', 'ip-d', { nowMs: baseMs });
    expect(blockedNonByok.allowed).toBe(false);
    expect(blockedNonByok.reason).toBe('DAILY_BUDGET_EXCEEDED');
    expect(blockedNonByok.retryAfterSec).toBe(60);

    // BYOK call on the same IP still passes when under IP rate limit
    const allowedByok = checkRateLimit('stt', 'ip-d', {
      isByok: true,
      nowMs: baseMs,
    });
    expect(allowedByok.allowed).toBe(true);
    expect(allowedByok.remaining).toBe(9);

    // BYOK is still enforced by per-IP sliding window limit
    process.env.STT_RATE_LIMIT_PER_MIN = '2';
    expect(
      checkRateLimit('stt', 'ip-byok-cap', { isByok: true, nowMs: baseMs })
        .allowed
    ).toBe(true);
    expect(
      checkRateLimit('stt', 'ip-byok-cap', { isByok: true, nowMs: baseMs })
        .allowed
    ).toBe(true);
    const byokRateLimited = checkRateLimit('stt', 'ip-byok-cap', {
      isByok: true,
      nowMs: baseMs,
    });
    expect(byokRateLimited.allowed).toBe(false);
    expect(byokRateLimited.reason).toBe('RATE_LIMITED');

    // Next UTC day resets the global daily budget fuse
    const nextDayMs = Date.UTC(2026, 0, 2, 0, 0, 0);
    const resetCall = checkRateLimit('stt', 'ip-e', { nowMs: nextDayMs });
    expect(resetCall.allowed).toBe(true);
  });
});
