import { NextResponse } from 'next/server';
import {
  VOX_ACCESS_TOKEN_COOKIE,
  VOX_PKCE_VERIFIER_COOKIE,
  VOX_REFRESH_TOKEN_COOKIE,
  parseCookieHeader,
  supabaseAuthExchangePkceCode,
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
  const code = (url.searchParams.get('code') || '').trim();
  const nextPath = sanitizeNextPath(url.searchParams.get('next'));
  const appOrigin = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || url.origin
  ).replace(/\/+$/, '');

  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const codeVerifier = cookies[VOX_PKCE_VERIFIER_COOKIE] || '';

  if (!code || !codeVerifier) {
    return NextResponse.redirect(
      `${appOrigin}/?auth_error=missing_pkce_params`,
      { status: 302 }
    );
  }

  const tokens = await supabaseAuthExchangePkceCode(code, codeVerifier);
  if (!tokens) {
    const errRes = NextResponse.redirect(
      `${appOrigin}/?auth_error=oauth_exchange_failed`,
      { status: 302 }
    );
    errRes.cookies.set(VOX_PKCE_VERIFIER_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return errRes;
  }

  const response = NextResponse.redirect(`${appOrigin}${nextPath}`, {
    status: 302,
  });

  response.cookies.set(VOX_ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.max(300, tokens.expiresIn),
  });
  if (tokens.refreshToken) {
    response.cookies.set(VOX_REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  response.cookies.set(VOX_PKCE_VERIFIER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });

  return response;
}
