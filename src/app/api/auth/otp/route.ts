import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  VOX_ACCESS_TOKEN_COOKIE,
  VOX_REFRESH_TOKEN_COOKIE,
  isSupabaseConfigured,
  supabaseAuthSendOtp,
  supabaseAuthVerifyOtp,
} from '@/server/supabaseAdmin';

const SendOtpSchema = z.object({
  action: z.literal('send'),
  email: z.string().trim().email().max(254),
});

const VerifyOtpSchema = z.object({
  action: z.literal('verify'),
  email: z.string().trim().email().max(254),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

const OtpBodySchema = z.discriminatedUnion('action', [
  SendOtpSchema,
  VerifyOtpSchema,
]);

export async function POST(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'AUTH_NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = OtpBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'VALIDATION_FAILED' },
      { status: 400 }
    );
  }

  if (parsed.data.action === 'send') {
    const result = await supabaseAuthSendOtp(parsed.data.email);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error || 'OTP_SEND_FAILED' },
        { status: 502 }
      );
    }
    return NextResponse.json({
      ok: true,
      sent: true,
    });
  }

  const tokens = await supabaseAuthVerifyOtp(
    parsed.data.email,
    parsed.data.token
  );
  if (!tokens) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_OR_EXPIRED_OTP' },
      { status: 401 }
    );
  }

  const response = NextResponse.json({
    ok: true,
    authenticated: true,
    user: tokens.user,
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

  return response;
}
