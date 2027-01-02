import { NextResponse } from 'next/server';
import { SUBSCRIPTION_PLANS, VOICE_PASS_PACKS } from '@/config/plans';
import { getEntitlementSnapshot } from '@/server/billing/entitlementStore';
import {
  getPaddleEnvironment,
  isPaddleConfigured,
} from '@/server/billing/paddle';

export const runtime = 'nodejs';

function parseCookieHeader(
  cookieHeader: string | null
): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function extractAccessToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookies = parseCookieHeader(request.headers.get('cookie'));
  return (
    cookies.vox_access_token ||
    cookies['sb-access-token'] ||
    null
  );
}

async function resolveAuthenticatedUserId(
  request: Request
): Promise<string | null> {
  const accessToken = extractAccessToken(request);
  if (!accessToken) return null;

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !apiKey) return null;

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: unknown };
    return typeof user.id === 'string' && user.id.trim()
      ? user.id.trim()
      : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const userId = await resolveAuthenticatedUserId(request);
  const entitlement = await getEntitlementSnapshot(userId);

  return NextResponse.json(
    {
      ok: true,
      entitlement,
      isPaddleConfigured: isPaddleConfigured(),
      paddleEnvironment: getPaddleEnvironment(),
      plans: SUBSCRIPTION_PLANS.map((plan) => ({
        id: plan.id,
        nameEn: plan.nameEn,
        nameZh: plan.nameZh,
        monthlyUsd: plan.monthlyUsd,
        yearlyUsd: plan.yearlyUsd,
        yearlySavingsPct: plan.yearlySavingsPct,
        popular: Boolean(plan.popular),
        quotas: plan.quotas,
      })),
      voicePasses: VOICE_PASS_PACKS.map((pack) => ({
        id: pack.id,
        runs: pack.runs,
        priceUsd: pack.priceUsd,
        nameEn: pack.nameEn,
        nameZh: pack.nameZh,
        badgeEn: pack.badgeEn,
        badgeZh: pack.badgeZh,
      })),
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
