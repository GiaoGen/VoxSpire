import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PlanTierId } from '@/config/plans';

/**
 * Short-lived HMAC-SHA256 Run Tokens, Guest Ownership Proofs (`vox_guest_proof`),
 * PKCE S256 helpers, and Cloudflare Turnstile verification (zero external deps).
 */

export const RUN_TOKEN_TTL_SEC = 45 * 60; // 45 minutes

const DEV_FALLBACK_RUN_SECRET = 'voxspire-local-dev-run-token-secret-v2';
const DEV_FALLBACK_GUEST_SECRET = 'voxspire-local-dev-guest-proof-secret-v2';
const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const VALID_TIERS = new Set<PlanTierId>(['guest', 'free', 'plus', 'pro']);

export interface RunTokenPayload {
  runId: string;
  subjectKey: string;
  mode: string;
  boardKey: string;
  tier: PlanTierId;
  iat: number; // Unix seconds
  exp: number; // Unix seconds
}

export type VerifyRunTokenResult =
  | { valid: true; payload: RunTokenPayload }
  | {
      valid: false;
      reason:
        | 'MALFORMED'
        | 'INVALID_SIGNATURE'
        | 'EXPIRED'
        | 'INVALID_PAYLOAD';
    };

export interface TurnstileVerificationResult {
  ok: boolean;
  skipped: boolean;
  errorCodes?: string[];
}

function getRunTokenSecret(
  env: Record<string, string | undefined> = process.env
): string {
  return (
    env.RUN_TOKEN_SECRET?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    DEV_FALLBACK_RUN_SECRET
  );
}

function getGuestProofSecret(
  env: Record<string, string | undefined> = process.env
): string {
  return (
    env.GUEST_PROOF_SECRET?.trim() ||
    env.RUN_TOKEN_SECRET?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    DEV_FALLBACK_GUEST_SECRET
  );
}

function hmacSha256Base64Url(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function signRunToken(
  input: Omit<RunTokenPayload, 'iat' | 'exp'> & {
    iat?: number;
    exp?: number;
  },
  opts?: {
    secret?: string;
    nowSec?: number;
    ttlSec?: number;
    env?: Record<string, string | undefined>;
  }
): string {
  const nowSec = Math.floor(opts?.nowSec ?? Date.now() / 1000);
  const ttlSec = Math.max(1, Math.floor(opts?.ttlSec ?? RUN_TOKEN_TTL_SEC));
  const payload: RunTokenPayload = {
    runId: input.runId,
    subjectKey: input.subjectKey,
    mode: input.mode,
    boardKey: input.boardKey,
    tier: input.tier,
    iat: input.iat ?? nowSec,
    exp: input.exp ?? nowSec + ttlSec,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const secret = opts?.secret ?? getRunTokenSecret(opts?.env);
  const sig = hmacSha256Base64Url(encodedPayload, secret);
  return `${encodedPayload}.${sig}`;
}

export function verifyRunToken(
  token: string,
  opts?: {
    secret?: string;
    nowSec?: number;
    env?: Record<string, string | undefined>;
  }
): VerifyRunTokenResult {
  if (typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'MALFORMED' };
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'MALFORMED' };
  }
  const [encodedPayload, providedSig] = parts;
  const secret = opts?.secret ?? getRunTokenSecret(opts?.env);
  const expectedSig = hmacSha256Base64Url(encodedPayload, secret);
  if (!safeCompareStrings(providedSig, expectedSig)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  let raw: unknown;
  try {
    const json = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    raw = JSON.parse(json);
  } catch {
    return { valid: false, reason: 'MALFORMED' };
  }

  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'INVALID_PAYLOAD' };
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.runId !== 'string' ||
    obj.runId.length < 4 ||
    typeof obj.subjectKey !== 'string' ||
    obj.subjectKey.length < 4 ||
    typeof obj.mode !== 'string' ||
    typeof obj.boardKey !== 'string' ||
    typeof obj.tier !== 'string' ||
    !VALID_TIERS.has(obj.tier as PlanTierId) ||
    typeof obj.iat !== 'number' ||
    typeof obj.exp !== 'number' ||
    !Number.isFinite(obj.iat) ||
    !Number.isFinite(obj.exp)
  ) {
    return { valid: false, reason: 'INVALID_PAYLOAD' };
  }

  const nowSec = Math.floor(opts?.nowSec ?? Date.now() / 1000);
  if (nowSec > obj.exp) {
    return { valid: false, reason: 'EXPIRED' };
  }

  return {
    valid: true,
    payload: {
      runId: obj.runId,
      subjectKey: obj.subjectKey,
      mode: obj.mode,
      boardKey: obj.boardKey,
      tier: obj.tier as PlanTierId,
      iat: obj.iat,
      exp: obj.exp,
    },
  };
}

/**
 * Signs an HMAC-SHA256 proof binding a browser's `vox_guest_proof` HttpOnly cookie
 * to a specific `guestId`, preventing guest leaderboard hijacking on `/api/auth/claim-guest`.
 */
export function signGuestProof(
  guestId: string,
  opts?: { secret?: string; env?: Record<string, string | undefined> }
): string {
  const cleanId = guestId.trim();
  const secret = opts?.secret ?? getGuestProofSecret(opts?.env);
  const sig = hmacSha256Base64Url(`guest-proof:v2:${cleanId}`, secret);
  return `v2.${sig}`;
}

export function verifyGuestProof(
  guestId: string,
  proof: string | null | undefined,
  opts?: { secret?: string; env?: Record<string, string | undefined> }
): boolean {
  if (!guestId || !proof || typeof proof !== 'string') return false;
  const cleanId = guestId.trim();
  if (cleanId.length < 4) return false;
  const expected = signGuestProof(cleanId, opts);
  return safeCompareStrings(proof.trim(), expected);
}

/**
 * Generates an RFC 7636 PKCE verifier + S256 challenge pair for Supabase OAuth.
 */
export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

/**
 * Verifies a Cloudflare Turnstile response token.
 * When `TURNSTILE_SECRET_KEY` is not configured (e.g. local dev / CI), skips cleanly
 * with `{ ok: true, skipped: true }` so local play is never blocked.
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  ip?: string,
  env: Record<string, string | undefined> = process.env
): Promise<TurnstileVerificationResult> {
  const secret = (env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    return { ok: true, skipped: true };
  }
  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    return {
      ok: false,
      skipped: false,
      errorCodes: ['missing-input-response'],
    };
  }
  try {
    const form = new URLSearchParams({
      secret,
      response: cleanToken,
    });
    if (ip && ip !== 'local') {
      form.set('remoteip', ip);
    }
    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        ok: false,
        skipped: false,
        errorCodes: [`http-${res.status}`],
      };
    }
    const data = (await res.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };
    return {
      ok: Boolean(data.success),
      skipped: false,
      errorCodes: Array.isArray(data['error-codes'])
        ? data['error-codes']
        : undefined,
    };
  } catch {
    return {
      ok: false,
      skipped: false,
      errorCodes: ['turnstile-network-error'],
    };
  }
}
