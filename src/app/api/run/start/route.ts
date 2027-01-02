import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp } from '@/ai/rateLimit';
import { ENDLESS_BOARD_KEY, isValidBoardKey } from '@/config/leaderboard';
import type { PlanTierId } from '@/config/plans';
import { consumeRunStart } from '@/server/quotaGuard';
import {
  signGuestProof,
  signRunToken,
  verifyGuestProof,
  verifyTurnstileToken,
} from '@/server/runToken';
import {
  VOX_GUEST_PROOF_COOKIE,
  getAuthenticatedUserFromRequest,
  isSupabaseConfigured,
  parseCookieHeader,
  supabaseRestSelect,
} from '@/server/supabaseAdmin';

const RunStartSchema = z.object({
  guestId: z.string().trim().min(4).max(96).optional(),
  mode: z.enum(['free', 'topic']).optional().default('free'),
  boardKey: z
    .string()
    .trim()
    .refine((v) => isValidBoardKey(v), 'Invalid boardKey')
    .optional()
    .default(ENDLESS_BOARD_KEY),
  turnstileToken: z.string().trim().max(4096).optional(),
});

interface EntitlementRow {
  tier?: string;
  plan_expires_at?: string | null;
  voice_pack_runs?: number;
}

function resolveActiveTier(row: EntitlementRow | undefined): PlanTierId {
  if (!row) return 'free';
  if (row.tier === 'plus' || row.tier === 'pro') {
    if (!row.plan_expires_at) return row.tier;
    const expiresMs = Date.parse(row.plan_expires_at);
    if (Number.isFinite(expiresMs) && expiresMs > Date.now()) {
      return row.tier;
    }
  }
  return 'free';
}

export async function POST(req: Request) {
  let rawBody: unknown = {};
  try {
    const text = await req.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = RunStartSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'VALIDATION_FAILED' },
      { status: 400 }
    );
  }

  const { mode, boardKey, turnstileToken } = parsed.data;
  const ip = getClientIp(req);
  const cookies = parseCookieHeader(req.headers.get('cookie'));

  // Resolve authenticated user if logged in
  const authUser = await getAuthenticatedUserFromRequest(req);

  let tier: PlanTierId = 'guest';
  let subjectKey = '';
  let userId: string | null = null;
  let guestId: string | null = parsed.data.guestId ?? null;
  let voicePackRuns: number | undefined;

  if (authUser) {
    userId = authUser.id;
    subjectKey = `user:${authUser.id}`;
    tier = 'free';
    if (isSupabaseConfigured()) {
      try {
        const rows = await supabaseRestSelect<EntitlementRow>(
          'user_entitlements',
          {
            select: 'tier,plan_expires_at,voice_pack_runs',
            user_id: `eq.${authUser.id}`,
            limit: '1',
          }
        );
        tier = resolveActiveTier(rows[0]);
        if (typeof rows[0]?.voice_pack_runs === 'number') {
          voicePackRuns = Math.max(0, rows[0].voice_pack_runs);
        }
      } catch {
        tier = 'free';
      }
    }
  } else {
    // Guest flow: verify Cloudflare Turnstile when configured
    const turnstile = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstile.ok) {
      return NextResponse.json(
        {
          ok: false,
          allowed: false,
          error: 'TURNSTILE_FAILED',
          errorCodes: turnstile.errorCodes,
        },
        { status: 403 }
      );
    }

    if (!guestId) {
      guestId = `guest-${randomUUID()}`;
    }
    subjectKey = `guest:${guestId}`;
    tier = 'guest';
  }

  const quota = await consumeRunStart({
    subjectKey,
    userId,
    guestId,
    tier,
    mode,
    boardKey,
    voicePackRuns,
  });

  const runToken =
    quota.allowed && quota.runId
      ? signRunToken({
          runId: quota.runId,
          subjectKey,
          mode,
          boardKey,
          tier: quota.tier,
        })
      : null;

  const response = NextResponse.json(
    {
      ok: true,
      allowed: quota.allowed,
      source: quota.source,
      runToken,
      runId: quota.runId,
      guestId,
      remainingDaily: quota.remainingDaily,
      remainingWeekly: quota.remainingWeekly,
      voicePackRuns: quota.voicePackRuns,
      tier: quota.tier,
      reason: quota.reason,
      fallbackMode: quota.fallbackMode,
    },
    { status: 200 }
  );

  // Issue or refresh HttpOnly `vox_guest_proof` cookie for guest ownership protection
  if (guestId) {
    const existingProof = cookies[VOX_GUEST_PROOF_COOKIE];
    if (!verifyGuestProof(guestId, existingProof)) {
      const proof = signGuestProof(guestId);
      response.cookies.set(VOX_GUEST_PROOF_COOKIE, proof, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    }
  }

  return response;
}
