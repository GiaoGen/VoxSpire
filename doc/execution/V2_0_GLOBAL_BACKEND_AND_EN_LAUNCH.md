# VoxSpire V2.0 Global Backend & EN Launch Architecture Runbook

> **Status**: Implemented (Wave 3 — Supabase Pro Postgres 17, Auth Claim, Distributed Quotas, 5-Layer Anti-Cheat & Edge Content Catalog)
> **Primary Migration**: `db/migrations/001_v2_global_backend.sql` (mirrored in `db/schema.sql`)

---

## 1. Architecture Overview

VoxSpire V2.0 runs on **Next.js App Router (Vercel Edge/Node)** + **Supabase Pro (Postgres 17 + GoTrue Auth + PostgREST)** with **zero additional runtime database SDK dependencies** (`fetch` + Node `crypto`) and **100% graceful offline/local degradation** when cloud environment variables are unset.

| Layer | Production Backend | Local / Unconfigured Fallback |
|---|---|---|
| **Auth & Session** | Supabase Auth (`SUPABASE_AUTH_DOMAIN` supported), Google/GitHub PKCE OAuth + Email 6-digit OTP via Resend SMTP, HttpOnly cookies | Returns `authenticated: false, cloudConfigured: false` cleanly |
| **Quotas & Anti-AFK** | Atomic Postgres `private.check_and_consume_ai_quota(...)` SECURITY DEFINER RPC | Faithful in-memory mirror in `src/server/quotaGuard.ts` |
| **Leaderboard & Anti-Cheat** | `leaderboard_entries` (<1.2KB/row, 3 indexes, `run_id UNIQUE`) + 5-layer POST validation | `NoopLocalLeaderboardRepo` + full 5-layer POST validation |
| **Content Catalog** | `content_topics` & `content_adhd_seeds` via `/api/content/catalog` (`s-maxage=3600`) | Static curated locale banks (`getTopicsForLocale`, `getAdhdSeedsForLocale`) |
| **Anti-Bot & Ownership** | Cloudflare Turnstile + HMAC-SHA256 `runToken` (45m) + HttpOnly `vox_guest_proof` | Turnstile auto-skips when `TURNSTILE_SECRET_KEY` is blank |

---

## 2. Database Schema & Supabase 2026+ RLS Security Matrix

All tables reside in `public` with `ENABLE ROW LEVEL SECURITY`. Policies strictly use `TO authenticated` + `(select auth.uid()) = user_id` (with both `USING` and `WITH CHECK` on `UPDATE`), and **never** reference `auth.role()` or `user_metadata`.

| # | Table | Purpose & Key Constraints | `anon` | `authenticated` | `service_role` |
|---|---|---|---|---|---|
| 1 | `profiles` | Public display profile; auto-created by `auth.users` INSERT trigger | None | `SELECT`, `UPDATE` own | Full |
| 2 | `user_entitlements` | Isolated billing tier (`free`/`plus`/`pro`), `plan_expires_at`, `voice_pack_runs >= 0` | None | **`SELECT` own only** | Full |
| 3 | `user_saves` | Cloud meta save with `revision BIGINT` optimistic lock; CHECK bans all BYOK keys | None | `SELECT`/`INSERT`/`UPDATE` own | Full |
| 4 | `usage_ledger` | `(subject_key, day_utc)` PK; separates `plan_runs_used` vs `pack_runs_used` | **Revoked** | **Revoked** | Full / RPC |
| 5 | `rate_limit_windows` | `UNLOGGED TABLE` for minute burst tracking + `pg_cron` `*/10 * * * *` cleanup | **Revoked** | **Revoked** | Full / RPC |
| 6 | `global_daily_budget` | Global daily run/LLM/cost totals & `circuit_open` kill switch | **Revoked** | **Revoked** | Full / RPC |
| 7 | `run_sessions` | Active run anti-AFK counters (`stt_seconds_used`, `stt_calls`, `llm_calls`, `ai_turns_verified`) | **Revoked** | **Revoked** | Full / RPC |
| 8 | `leaderboard_entries` | `<1.2KB` row budget (`metadata <= 1024B`), 3 indexes, `run_id UUID UNIQUE`, `verified`, `locale`, `badge_tier` | `SELECT` | `SELECT` | Full |
| 9 | `billing_customers` / `billing_subscriptions` / `billing_events` | Paddle MoR customer mapping, subscriptions (`SELECT` own only), idempotent webhook PK `(provider, event_id)` | **Revoked** | `SELECT` own on `billing_subscriptions` only | Full |
| 10 | `content_topics` / `content_adhd_seeds` | Remote-updatable bilingual debate topics (`prep_variants JSONB`) & ADHD seed words | `SELECT` active | `SELECT` active | Full |

### Privileged `private` Schema RPCs (`SECURITY DEFINER`, `SET search_path = ''`)
- `private.check_and_consume_ai_quota(...)`: Atomically checks minute burst rate limit, global daily circuit breaker, daily & 7-day rolling `plan_runs_used`, automatic `voice_pack_runs` debit when plan quota is exhausted, and per-run STT/LLM anti-AFK caps (`600s/90/48` for Guest/Free/Plus; `900s/135/72` for Pro).
- `private.claim_guest_entries(p_guest_id, p_user_id)`: Atomically claims unowned guest leaderboard rows and run sessions for a newly authenticated user.
- Both functions explicitly `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`.

---

## 3. API Endpoints & Anti-Cheat Contract

| Endpoint | Method | Responsibility |
|---|---|---|
| `/api/run/start` | `POST` | Verifies Turnstile (guests), issues HttpOnly `vox_guest_proof`, runs `consumeRunStart`, returns signed 45-min `runToken` or graceful `fallbackMode: 'browser_mic'`. |
| `/api/auth/session` | `GET` / `DELETE` | Reads session + `profiles` + `user_entitlements`, or clears HttpOnly auth cookies on sign-out. |
| `/api/auth/oauth` | `GET` | Starts Google/GitHub PKCE S256 OAuth flow and stores `vox_pkce_verifier` HttpOnly cookie. |
| `/api/auth/callback` | `GET` | Exchanges PKCE code for Supabase JWTs, sets HttpOnly `vox_sb_access`/`vox_sb_refresh`, redirects safely. |
| `/api/auth/otp` | `POST` | Sends (`action: 'send'`) or verifies (`action: 'verify'`) 6-digit Email OTP. |
| `/api/auth/claim-guest` | `POST` | Requires auth + valid `vox_guest_proof` cookie; claims guest leaderboard rows & merges BYOK-free save metadata. |
| `/api/content/catalog` | `GET` | Returns locale-filtered topics & ADHD seeds with `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`. |
| `/api/leaderboard` | `GET` / `POST` | **5-Layer Anti-Cheat**: (1) `runToken` HMAC + single-use `runId` anti-replay (`409`), (2) `settlementBonus <= 1500` & `finalScore === realtimeScore + settlementBonus`, (3) plausible duration & score velocity, (4) `metadata <= 1024B` & body `<= 4096B`, (5) per-IP rate limiting + Zod stripping of raw transcripts. |

---

## 4. Production EN Launch Runbook

1. **Provision Supabase Pro (US-East / Frankfurt)**
   - Enable `pg_cron` extension in Supabase Dashboard → Database → Extensions.
   - Apply `db/migrations/001_v2_global_backend.sql` via `supabase db push` or SQL Editor.
   - Verify RLS advisor reports **0 errors / 0 exposed tables**.
   - Configure Custom Auth Domain (`SUPABASE_AUTH_DOMAIN=https://auth.voxspire.app`) and Resend SMTP for Email OTP.
   - Enable Google & GitHub OAuth providers with callback `https://voxspire.app/api/auth/callback`.
2. **Configure Environment Variables (Vercel Production)**
   - Populate all keys from `.env.example` (generate `RUN_TOKEN_SECRET` & `GUEST_PROOF_SECRET` with `openssl rand -hex 32`).
   - Set `NEXT_PUBLIC_DEFAULT_LOCALE=en-US`, `ENFORCE_RUN_TOKEN=true`, and configure `TURNSTILE_SECRET_KEY` + `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
   - Configure STT failover (`STT_PRIMARY_PROVIDER=groq`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `DEEPGRAM_API_KEY`) and LLM (`GEMINI_API_KEY`, `OPENAI_API_KEY`).
3. **Post-Deploy Smoke Checks**
   - `GET /api/content/catalog?locale=en-US` → verify `200`, `Cache-Control` header, and 12 EN topics starting with `hot_dog_sandwich`.
   - `POST /api/run/start` (guest) → verify `vox_guest_proof` HttpOnly cookie + signed `runToken`, and 2nd call returns `fallbackMode: 'browser_mic'`.
   - `POST /api/leaderboard` → verify valid `runToken` succeeds (`verified: true`), replay returns `409`, and tampered score returns `400`.
4. **Incident / Cost Spike Mitigation**
   - Flip `FREE_CHROME_DEFAULT_WEBSPEECH=true` to route Chrome free users to browser Web Speech API immediately.
   - Set `UPDATE public.global_daily_budget SET circuit_open = TRUE WHERE day_utc = CURRENT_DATE;` to halt cloud AI spend instantly while keeping browser mic playable.
