/**
 * Zero-dependency Supabase Pro Admin & Auth REST client (V2.0).
 *
 * - Uses native `fetch` against PostgREST (`/rest/v1/*`) and GoTrue (`/auth/v1/*`).
 * - Supports custom branded auth domain via `SUPABASE_AUTH_DOMAIN` (e.g. `https://auth.voxspire.app`).
 * - Gracefully reports `isSupabaseConfigured() === false` when env vars are absent so
 *   local dev and CI tests work 100% offline with zero crashes.
 */

export const VOX_ACCESS_TOKEN_COOKIE = 'vox_sb_access';
export const VOX_REFRESH_TOKEN_COOKIE = 'vox_sb_refresh';
export const VOX_PKCE_VERIFIER_COOKIE = 'vox_pkce_verifier';
export const VOX_GUEST_PROOF_COOKIE = 'vox_guest_proof';

export interface SupabaseRuntimeConfig {
  url: string;
  authBaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}

export interface SupabaseAuthUser {
  id: string;
  email: string | null;
  phone?: string | null;
  createdAt?: string;
}

export interface SupabaseAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: SupabaseAuthUser | null;
}

function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getSupabaseConfig(
  env: Record<string, string | undefined> = process.env
): SupabaseRuntimeConfig | null {
  const url = normalizeOrigin(
    env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || ''
  );
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (
    env.SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !serviceRoleKey) {
    return null;
  }
  const authDomain = normalizeOrigin(env.SUPABASE_AUTH_DOMAIN || '');
  return {
    url,
    authBaseUrl: authDomain || url,
    anonKey: anonKey || serviceRoleKey,
    serviceRoleKey,
  };
}

export function isSupabaseConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getSupabaseConfig(env) !== null;
}

function buildServiceHeaders(
  cfg: SupabaseRuntimeConfig,
  extra?: Record<string, string>
): Record<string, string> {
  return {
    apikey: cfg.serviceRoleKey,
    Authorization: `Bearer ${cfg.serviceRoleKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function supabaseRestSelect<T>(
  table: string,
  params: Record<string, string>,
  opts?: { env?: Record<string, string | undefined>; schema?: string }
): Promise<T[]> {
  const cfg = getSupabaseConfig(opts?.env);
  if (!cfg) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  const qs = new URLSearchParams(params).toString();
  const extraHeaders: Record<string, string> = {};
  if (opts?.schema) {
    extraHeaders['Accept-Profile'] = opts.schema;
  }
  const res = await fetch(
    `${cfg.url}/rest/v1/${encodeURIComponent(table)}${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      headers: buildServiceHeaders(cfg, extraHeaders),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase SELECT ${table} failed (${res.status})`);
  }
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as T[]) : [];
}

export async function supabaseRestUpsert<T>(
  table: string,
  payload: Record<string, unknown> | Record<string, unknown>[],
  opts?: {
    env?: Record<string, string | undefined>;
    onConflict?: string;
    schema?: string;
  }
): Promise<T[]> {
  const cfg = getSupabaseConfig(opts?.env);
  if (!cfg) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  const qs = opts?.onConflict
    ? `?on_conflict=${encodeURIComponent(opts.onConflict)}`
    : '';
  const extraHeaders: Record<string, string> = {
    Prefer: 'resolution=merge-duplicates,return=representation',
  };
  if (opts?.schema) {
    extraHeaders['Content-Profile'] = opts.schema;
    extraHeaders['Accept-Profile'] = opts.schema;
  }
  const res = await fetch(
    `${cfg.url}/rest/v1/${encodeURIComponent(table)}${qs}`,
    {
      method: 'POST',
      headers: buildServiceHeaders(cfg, extraHeaders),
      body: JSON.stringify(payload),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase UPSERT ${table} failed (${res.status})`);
  }
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as T[]) : [];
}

export async function supabaseRestUpdate<T>(
  table: string,
  filters: Record<string, string>,
  patch: Record<string, unknown>,
  opts?: { env?: Record<string, string | undefined>; schema?: string }
): Promise<T[]> {
  const cfg = getSupabaseConfig(opts?.env);
  if (!cfg) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  const qs = new URLSearchParams(filters).toString();
  const extraHeaders: Record<string, string> = {
    Prefer: 'return=representation',
  };
  if (opts?.schema) {
    extraHeaders['Content-Profile'] = opts.schema;
    extraHeaders['Accept-Profile'] = opts.schema;
  }
  const res = await fetch(
    `${cfg.url}/rest/v1/${encodeURIComponent(table)}?${qs}`,
    {
      method: 'PATCH',
      headers: buildServiceHeaders(cfg, extraHeaders),
      body: JSON.stringify(patch),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase UPDATE ${table} failed (${res.status})`);
  }
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as T[]) : [];
}

/**
 * Calls a Postgres RPC function via PostgREST (`/rest/v1/rpc/<fn>`).
 * Supports calling `private` schema SECURITY DEFINER functions via
 * `Content-Profile: private` / `Accept-Profile: private`.
 */
export async function supabaseRpc<T>(
  fnName: string,
  params: Record<string, unknown>,
  opts?: {
    schema?: 'public' | 'private';
    env?: Record<string, string | undefined>;
  }
): Promise<T> {
  const cfg = getSupabaseConfig(opts?.env);
  if (!cfg) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  const schema = opts?.schema ?? 'public';
  const extraHeaders: Record<string, string> = {};
  if (schema !== 'public') {
    extraHeaders['Content-Profile'] = schema;
    extraHeaders['Accept-Profile'] = schema;
  }
  const res = await fetch(
    `${cfg.url}/rest/v1/rpc/${encodeURIComponent(fnName)}`,
    {
      method: 'POST',
      headers: buildServiceHeaders(cfg, extraHeaders),
      body: JSON.stringify(params),
      cache: 'no-store',
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Supabase RPC ${schema}.${fnName} failed (${res.status}): ${errText.slice(0, 200)}`
    );
  }
  return (await res.json()) as T;
}

function mapRawAuthUser(raw: unknown): SupabaseAuthUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id) return null;
  return {
    id: obj.id,
    email: typeof obj.email === 'string' ? obj.email : null,
    phone: typeof obj.phone === 'string' ? obj.phone : null,
    createdAt: typeof obj.created_at === 'string' ? obj.created_at : undefined,
  };
}

export async function supabaseAuthGetUser(
  accessToken: string,
  env: Record<string, string | undefined> = process.env
): Promise<SupabaseAuthUser | null> {
  const cfg = getSupabaseConfig(env);
  if (!cfg || !accessToken.trim()) return null;
  const res = await fetch(`${cfg.authBaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${accessToken.trim()}`,
    },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as unknown;
  return mapRawAuthUser(data);
}

export async function supabaseAuthSendOtp(
  email: string,
  env: Record<string, string | undefined> = process.env
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) {
    return { ok: false, error: 'SUPABASE_NOT_CONFIGURED' };
  }
  const res = await fetch(`${cfg.authBaseUrl}/auth/v1/otp`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      create_user: true,
    }),
    cache: 'no-store',
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, error: errText.slice(0, 200) || `HTTP_${res.status}` };
  }
  return { ok: true };
}

export async function supabaseAuthVerifyOtp(
  email: string,
  token: string,
  env: Record<string, string | undefined> = process.env
): Promise<SupabaseAuthTokens | null> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return null;
  const res = await fetch(`${cfg.authBaseUrl}/auth/v1/verify`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      token: token.trim(),
      type: 'email',
    }),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  const accessToken =
    typeof data.access_token === 'string' ? data.access_token : '';
  const refreshToken =
    typeof data.refresh_token === 'string' ? data.refresh_token : '';
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken,
    expiresIn:
      typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
        ? data.expires_in
        : 3600,
    user: mapRawAuthUser(data.user),
  };
}

export async function supabaseAuthExchangePkceCode(
  authCode: string,
  codeVerifier: string,
  env: Record<string, string | undefined> = process.env
): Promise<SupabaseAuthTokens | null> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return null;
  const res = await fetch(
    `${cfg.authBaseUrl}/auth/v1/token?grant_type=pkce`,
    {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_code: authCode,
        code_verifier: codeVerifier,
      }),
      cache: 'no-store',
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  const accessToken =
    typeof data.access_token === 'string' ? data.access_token : '';
  const refreshToken =
    typeof data.refresh_token === 'string' ? data.refresh_token : '';
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken,
    expiresIn:
      typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
        ? data.expires_in
        : 3600,
    user: mapRawAuthUser(data.user),
  };
}

export function buildSupabaseOAuthUrl(opts: {
  provider: 'google' | 'github';
  redirectTo: string;
  codeChallenge: string;
  env?: Record<string, string | undefined>;
}): string | null {
  const cfg = getSupabaseConfig(opts.env);
  if (!cfg) return null;
  const params = new URLSearchParams({
    provider: opts.provider,
    redirect_to: opts.redirectTo,
    code_challenge: opts.codeChallenge,
    code_challenge_method: 's256',
  });
  return `${cfg.authBaseUrl}/auth/v1/authorize?${params.toString()}`;
}

/**
 * Lightweight Cookie header parser (zero external dependencies).
 */
export function parseCookieHeader(
  cookieHeader: string | null
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Resolves the authenticated Supabase user from a Request's HttpOnly cookie
 * (`vox_sb_access`) or `Authorization: Bearer <token>` header.
 */
export async function getAuthenticatedUserFromRequest(
  req: Request,
  env: Record<string, string | undefined> = process.env
): Promise<SupabaseAuthUser | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) {
      return supabaseAuthGetUser(bearer, env);
    }
  }
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const accessToken = cookies[VOX_ACCESS_TOKEN_COOKIE];
  if (!accessToken) return null;
  return supabaseAuthGetUser(accessToken, env);
}
