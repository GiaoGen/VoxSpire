import { NextResponse } from 'next/server';
import { generatePkcePair } from '@/server/runToken';
import {
  VOX_PKCE_VERIFIER_COOKIE,
  buildSupabaseOAuthUrl,
} from '@/server/supabaseAdmin';

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  return trimmed;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawProvider = (url.searchParams.get('provider') || '').toLowerCase();
  if (rawProvider !== 'google' && rawProvider !== 'github') {
    return NextResponse.json(
      { ok: false, error: 'UNSUPPORTED_PROVIDER' },
      { status: 400 }
    );
  }

  const nextPath = sanitizeNextPath(url.searchParams.get('next'));
  const appOrigin = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || url.origin
  ).replace(/\/+$/, '');
  const redirectTo = `${appOrigin}/api/auth/callback?next=${encodeURIComponent(nextPath)}`;

  const { codeVerifier, codeChallenge } = generatePkcePair();
  const authorizeUrl = buildSupabaseOAuthUrl({
    provider: rawProvider,
    redirectTo,
    codeChallenge,
  });

  if (!authorizeUrl) {
    return NextResponse.json(
      { ok: false, error: 'AUTH_NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  const response = NextResponse.redirect(authorizeUrl, { status: 302 });
  response.cookies.set(VOX_PKCE_VERIFIER_COOKIE, codeVerifier, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });
  return response;
}
