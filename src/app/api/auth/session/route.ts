import { NextResponse } from 'next/server';
import type { PlanTierId } from '@/config/plans';
import {
  VOX_ACCESS_TOKEN_COOKIE,
  VOX_REFRESH_TOKEN_COOKIE,
  getAuthenticatedUserFromRequest,
  isSupabaseConfigured,
  supabaseRestSelect,
} from '@/server/supabaseAdmin';

interface ProfileRow {
  user_id: string;
  display_name: string;
  locale: string;
  avatar_hero: string;
}

interface EntitlementRow {
  tier: string;
  billing_interval: string | null;
  plan_expires_at: string | null;
  voice_pack_runs: number;
}

export async function GET(req: Request) {
  const cloudConfigured = isSupabaseConfigured();
  const user = await getAuthenticatedUserFromRequest(req);

  if (!user) {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      cloudConfigured,
      user: null,
      profile: null,
      entitlements: {
        tier: 'guest' as PlanTierId,
        billingInterval: null,
        planExpiresAt: null,
        voicePackRuns: 0,
      },
    });
  }

  let profile: {
    displayName: string;
    locale: string;
    avatarHero: string;
  } | null = null;
  let entitlements: {
    tier: PlanTierId;
    billingInterval: string | null;
    planExpiresAt: string | null;
    voicePackRuns: number;
  } = {
    tier: 'free',
    billingInterval: null,
    planExpiresAt: null,
    voicePackRuns: 0,
  };

  if (cloudConfigured) {
    try {
      const [profiles, ents] = await Promise.all([
        supabaseRestSelect<ProfileRow>('profiles', {
          select: 'user_id,display_name,locale,avatar_hero',
          user_id: `eq.${user.id}`,
          limit: '1',
        }),
        supabaseRestSelect<EntitlementRow>('user_entitlements', {
          select: 'tier,billing_interval,plan_expires_at,voice_pack_runs',
          user_id: `eq.${user.id}`,
          limit: '1',
        }),
      ]);

      if (profiles[0]) {
        profile = {
          displayName: profiles[0].display_name,
          locale: profiles[0].locale,
          avatarHero: profiles[0].avatar_hero,
        };
      }

      if (ents[0]) {
        const rawTier = ents[0].tier;
        const activePaid =
          (rawTier === 'plus' || rawTier === 'pro') &&
          (!ents[0].plan_expires_at ||
            Date.parse(ents[0].plan_expires_at) > Date.now());
        entitlements = {
          tier: activePaid ? (rawTier as PlanTierId) : 'free',
          billingInterval: ents[0].billing_interval,
          planExpiresAt: ents[0].plan_expires_at,
          voicePackRuns: Math.max(0, Number(ents[0].voice_pack_runs) || 0),
        };
      }
    } catch {
      // Return authenticated user cleanly even if profile/entitlement read fails transiently
    }
  }

  return NextResponse.json({
    ok: true,
    authenticated: true,
    cloudConfigured,
    user,
    profile,
    entitlements,
  });
}

export async function DELETE() {
  const response = NextResponse.json({
    ok: true,
    authenticated: false,
  });
  response.cookies.set(VOX_ACCESS_TOKEN_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set(VOX_REFRESH_TOKEN_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
