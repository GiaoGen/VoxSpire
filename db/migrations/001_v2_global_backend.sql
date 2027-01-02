-- ============================================================================
-- VoxSpire V2.0 Global Backend Migration (Postgres 17 / Supabase Pro)
-- Migration: 001_v2_global_backend.sql
--
-- Security Baseline (Supabase 2026+):
--   1. Row Level Security (RLS) is ENABLED on EVERY table in public.
--   2. Policies rely strictly on role-targeted grants (`TO authenticated`) and `(select auth.uid())`,
--      never on legacy JWT helper calls or mutable profile claims.
--   3. All user-scoped policies use `TO authenticated` + `(select auth.uid()) = user_id`
--      with explicit USING + WITH CHECK on UPDATE.
--   4. Entitlements & billing subscriptions are SELECT-only for authenticated users.
--   5. Ledger, rate limits, global budget, run sessions, billing customers/events
--      are completely inaccessible to anon/authenticated (service_role only).
--   6. Atomic quota & guest-claim RPCs live in `private` schema as SECURITY DEFINER
--      with `SET search_path = ''`, granted exclusively to `service_role`.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Private schema for privileged SECURITY DEFINER RPCs (never exposed to PostgREST anon/auth)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

-- ============================================================================
-- 1. PROFILES (public display profile; zero billing/entitlement columns)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name  TEXT NOT NULL DEFAULT 'Forest Traveler',
  locale        TEXT NOT NULL DEFAULT 'en-US',
  avatar_hero   TEXT NOT NULL DEFAULT 'acorn_knight',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_profiles_display_name_len CHECK (char_length(display_name) BETWEEN 1 AND 24),
  CONSTRAINT chk_profiles_locale_valid     CHECK (locale IN ('en-US', 'zh-CN'))
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. USER ENTITLEMENTS (isolated from profiles to prevent client tampering)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  user_id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier              TEXT NOT NULL DEFAULT 'free',
  billing_interval  TEXT NULL,
  plan_expires_at   TIMESTAMPTZ NULL,
  voice_pack_runs   INTEGER NOT NULL DEFAULT 0,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_entitlements_tier     CHECK (tier IN ('free', 'plus', 'pro')),
  CONSTRAINT chk_entitlements_interval CHECK (billing_interval IS NULL OR billing_interval IN ('monthly', 'yearly')),
  CONSTRAINT chk_entitlements_pack_nn  CHECK (voice_pack_runs >= 0)
);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS entitlements_select_own ON public.user_entitlements;
CREATE POLICY entitlements_select_own
  ON public.user_entitlements
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- Auto-provision profile + free entitlement row when a new auth.users row is created
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name, locale)
  VALUES (NEW.id, 'Forest Traveler', 'en-US')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_entitlements (user_id, tier, voice_pack_runs)
  VALUES (NEW.id, 'free', 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION private.handle_new_auth_user();
  END IF;
END $$;

-- ============================================================================
-- 3. USER SAVES (cloud meta progression with optimistic concurrency; NO BYOK)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_saves (
  user_id     UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  revision    BIGINT NOT NULL DEFAULT 1,
  coins       INTEGER NOT NULL DEFAULT 0,
  meta_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_user_saves_revision_pos CHECK (revision >= 1),
  CONSTRAINT chk_user_saves_coins_nonneg CHECK (coins >= 0),
  CONSTRAINT chk_user_saves_meta_object  CHECK (jsonb_typeof(meta_json) = 'object'),
  CONSTRAINT chk_user_saves_meta_size    CHECK (octet_length(meta_json::text) <= 32768),
  CONSTRAINT chk_user_saves_no_byok      CHECK (
    NOT (meta_json ? 'byok')
    AND NOT (meta_json ? 'apiKey')
    AND NOT (meta_json ? 'api_key')
    AND NOT (meta_json ? 'customEndpoint')
    AND NOT (meta_json ? 'sttApiKey')
    AND NOT (meta_json ? 'llmApiKey')
  )
);

ALTER TABLE public.user_saves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_saves_select_own ON public.user_saves;
CREATE POLICY user_saves_select_own
  ON public.user_saves
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS user_saves_insert_own ON public.user_saves;
CREATE POLICY user_saves_insert_own
  ON public.user_saves
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS user_saves_update_own ON public.user_saves;
CREATE POLICY user_saves_update_own
  ON public.user_saves
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. USAGE LEDGER (separate plan_runs_used vs pack_runs_used; service_role only)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.usage_ledger (
  subject_key      TEXT NOT NULL,
  day_utc          DATE NOT NULL,
  plan_runs_used   INTEGER NOT NULL DEFAULT 0,
  pack_runs_used   INTEGER NOT NULL DEFAULT 0,
  stt_seconds_used INTEGER NOT NULL DEFAULT 0,
  stt_calls        INTEGER NOT NULL DEFAULT 0,
  llm_calls        INTEGER NOT NULL DEFAULT 0,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (subject_key, day_utc),
  CONSTRAINT chk_usage_ledger_nonneg CHECK (
    plan_runs_used >= 0
    AND pack_runs_used >= 0
    AND stt_seconds_used >= 0
    AND stt_calls >= 0
    AND llm_calls >= 0
  )
);

CREATE INDEX IF NOT EXISTS idx_usage_ledger_day_subject
  ON public.usage_ledger (day_utc DESC, subject_key);

ALTER TABLE public.usage_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.usage_ledger FROM anon, authenticated;

-- ============================================================================
-- 5. RATE LIMIT WINDOWS (UNLOGGED high-churn burst table + pg_cron cleanup)
-- ============================================================================
CREATE UNLOGGED TABLE IF NOT EXISTS public.rate_limit_windows (
  bucket_key    TEXT NOT NULL,
  window_start  TIMESTAMPTZ NOT NULL,
  hits          INTEGER NOT NULL DEFAULT 1,

  PRIMARY KEY (bucket_key, window_start),
  CONSTRAINT chk_rate_limit_hits_nonneg CHECK (hits >= 0)
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_windows_start
  ON public.rate_limit_windows (window_start);

ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rate_limit_windows FROM anon, authenticated;

-- Register pg_cron cleanup every 10 minutes when pg_cron is enabled on Supabase Pro
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'voxspire_prune_rate_limit_windows';

    PERFORM cron.schedule(
      'voxspire_prune_rate_limit_windows',
      '*/10 * * * *',
      $cron$DELETE FROM public.rate_limit_windows WHERE window_start < NOW() - INTERVAL '15 minutes';$cron$
    );
  END IF;
END $$;

-- ============================================================================
-- 6. GLOBAL DAILY BUDGET (circuit breaker for runaway AI spend; service_role only)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.global_daily_budget (
  day_utc              DATE PRIMARY KEY,
  total_runs           INTEGER NOT NULL DEFAULT 0,
  total_stt_seconds    INTEGER NOT NULL DEFAULT 0,
  total_llm_calls      INTEGER NOT NULL DEFAULT 0,
  estimated_cost_cents INTEGER NOT NULL DEFAULT 0,
  circuit_open         BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_global_budget_nonneg CHECK (
    total_runs >= 0
    AND total_stt_seconds >= 0
    AND total_llm_calls >= 0
    AND estimated_cost_cents >= 0
  )
);

ALTER TABLE public.global_daily_budget ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.global_daily_budget FROM anon, authenticated;

-- ============================================================================
-- 7. RUN SESSIONS (anti-AFK caps & anti-replay verification; service_role only)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.run_sessions (
  run_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_key       TEXT NOT NULL,
  user_id           UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  guest_id          TEXT NULL,
  tier              TEXT NOT NULL DEFAULT 'guest',
  mode              TEXT NOT NULL DEFAULT 'free',
  board_key         TEXT NOT NULL DEFAULT 'endless',
  quota_source      TEXT NOT NULL DEFAULT 'plan',
  stt_seconds_used  INTEGER NOT NULL DEFAULT 0,
  stt_calls         INTEGER NOT NULL DEFAULT 0,
  llm_calls         INTEGER NOT NULL DEFAULT 0,
  ai_turns_verified INTEGER NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'active',
  started_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at      TIMESTAMPTZ NULL,

  CONSTRAINT chk_run_sessions_tier CHECK (tier IN ('guest', 'free', 'plus', 'pro')),
  CONSTRAINT chk_run_sessions_quota_source CHECK (quota_source IN ('guest_trial', 'plan', 'voice_pack', 'browser_mic')),
  CONSTRAINT chk_run_sessions_status CHECK (status IN ('active', 'completed', 'aborted', 'expired')),
  CONSTRAINT chk_run_sessions_counters_nonneg CHECK (
    stt_seconds_used >= 0
    AND stt_calls >= 0
    AND llm_calls >= 0
    AND ai_turns_verified >= 0
  )
);

CREATE INDEX IF NOT EXISTS idx_run_sessions_subject_started
  ON public.run_sessions (subject_key, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_run_sessions_guest
  ON public.run_sessions (guest_id)
  WHERE guest_id IS NOT NULL;

ALTER TABLE public.run_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.run_sessions FROM anon, authenticated;

-- ============================================================================
-- 8. LEADERBOARD ENTRIES (V1.4 <1.2KB budget + V2.0 run_id/verified/locale/badge)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.leaderboard_entries (
  id               TEXT PRIMARY KEY,
  board_key        TEXT NOT NULL,
  guest_id         TEXT NOT NULL,
  user_id          TEXT NULL,
  player_name      TEXT NOT NULL,
  hero_id          TEXT NOT NULL,
  final_weapon_id  TEXT NOT NULL,
  hero_level       INTEGER NOT NULL DEFAULT 1,
  final_score      INTEGER NOT NULL,
  realtime_score   INTEGER NOT NULL,
  settlement_bonus INTEGER NOT NULL DEFAULT 0,
  grade            TEXT NOT NULL,
  kills            INTEGER NOT NULL DEFAULT 0,
  max_floor        INTEGER NOT NULL DEFAULT 1,
  duration_sec     INTEGER NOT NULL DEFAULT 0,
  top_quote        TEXT NOT NULL DEFAULT '',
  metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,
  run_id           UUID NULL UNIQUE,
  verified         BOOLEAN NOT NULL DEFAULT FALSE,
  locale           TEXT NOT NULL DEFAULT 'en-US',
  badge_tier       TEXT NOT NULL DEFAULT 'free',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_lb_board_key_len      CHECK (char_length(board_key) BETWEEN 1 AND 64),
  CONSTRAINT chk_lb_player_name_len    CHECK (char_length(player_name) BETWEEN 1 AND 16),
  CONSTRAINT chk_lb_top_quote_len      CHECK (char_length(top_quote) <= 36),
  CONSTRAINT chk_lb_grade_valid        CHECK (grade IN ('S', 'A', 'B', 'C')),
  CONSTRAINT chk_lb_badge_tier_valid   CHECK (badge_tier IN ('guest', 'free', 'plus', 'pro')),
  CONSTRAINT chk_lb_scores_nonneg      CHECK (
    final_score >= 0
    AND realtime_score >= 0
    AND settlement_bonus >= 0
    AND kills >= 0
    AND max_floor >= 1
    AND duration_sec >= 0
  ),
  CONSTRAINT chk_lb_metadata_object    CHECK (jsonb_typeof(metadata) = 'object'),
  CONSTRAINT chk_lb_metadata_size      CHECK (octet_length(metadata::text) <= 1024)
);

-- Idempotent V1.4 -> V2.0 incremental column upgrade for existing installations
ALTER TABLE public.leaderboard_entries
  ADD COLUMN IF NOT EXISTS run_id UUID NULL,
  ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en-US',
  ADD COLUMN IF NOT EXISTS badge_tier TEXT NOT NULL DEFAULT 'free';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_lb_run_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.leaderboard_entries'::regclass
      AND contype = 'u'
      AND array_to_string(conkey, ',') = (
        SELECT attnum::text FROM pg_attribute
        WHERE attrelid = 'public.leaderboard_entries'::regclass AND attname = 'run_id'
      )
  ) THEN
    ALTER TABLE public.leaderboard_entries
      ADD CONSTRAINT uq_lb_run_id UNIQUE (run_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_lb_badge_tier_valid'
  ) THEN
    ALTER TABLE public.leaderboard_entries
      ADD CONSTRAINT chk_lb_badge_tier_valid CHECK (badge_tier IN ('guest', 'free', 'plus', 'pro'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_lb_metadata_size'
  ) THEN
    ALTER TABLE public.leaderboard_entries
      ADD CONSTRAINT chk_lb_metadata_object CHECK (jsonb_typeof(metadata) = 'object'),
      ADD CONSTRAINT chk_lb_metadata_size CHECK (octet_length(metadata::text) <= 1024);
  END IF;
END $$;

-- Disciplined 3-index design (deliberately NO GIN index on `metadata`)
CREATE INDEX IF NOT EXISTS idx_lb_board_score
  ON public.leaderboard_entries (board_key, final_score DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_lb_guest_id
  ON public.leaderboard_entries (guest_id);

CREATE INDEX IF NOT EXISTS idx_lb_user_id
  ON public.leaderboard_entries (user_id)
  WHERE user_id IS NOT NULL;

ALTER TABLE public.leaderboard_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS leaderboard_public_read ON public.leaderboard_entries;
CREATE POLICY leaderboard_public_read
  ON public.leaderboard_entries
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- ============================================================================
-- 9. BILLING TABLES (Paddle MoR: customers, subscriptions, idempotent events)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.billing_customers (
  user_id               UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider              TEXT NOT NULL DEFAULT 'paddle',
  provider_customer_id  TEXT NOT NULL UNIQUE,
  email                 TEXT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.billing_customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_customers FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.billing_subscriptions (
  id                    TEXT PRIMARY KEY,
  user_id               UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider              TEXT NOT NULL DEFAULT 'paddle',
  tier                  TEXT NOT NULL,
  billing_interval      TEXT NOT NULL,
  status                TEXT NOT NULL,
  current_period_end    TIMESTAMPTZ NULL,
  cancel_at_period_end  BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_billing_sub_tier CHECK (tier IN ('plus', 'pro')),
  CONSTRAINT chk_billing_sub_interval CHECK (billing_interval IN ('monthly', 'yearly'))
);

CREATE INDEX IF NOT EXISTS idx_billing_subscriptions_user
  ON public.billing_subscriptions (user_id, updated_at DESC);

ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS billing_subscriptions_select_own ON public.billing_subscriptions;
CREATE POLICY billing_subscriptions_select_own
  ON public.billing_subscriptions
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS public.billing_events (
  provider      TEXT NOT NULL,
  event_id      TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  payload       JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (provider, event_id)
);

ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_events FROM anon, authenticated;

-- ============================================================================
-- 10. CONTENT CATALOG TABLES (Edge-cached official topics & ADHD seed bank)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.content_topics (
  id              TEXT PRIMARY KEY,
  emoji           TEXT NOT NULL,
  locale_scope    TEXT NOT NULL DEFAULT 'all',
  category_en     TEXT NOT NULL,
  category_zh     TEXT NOT NULL,
  title_en        TEXT NOT NULL,
  title_zh        TEXT NOT NULL,
  tags_en         TEXT[] NOT NULL DEFAULT '{}',
  tags_zh         TEXT[] NOT NULL DEFAULT '{}',
  prompt_hint_en  TEXT NOT NULL DEFAULT '',
  prompt_hint_zh  TEXT NOT NULL DEFAULT '',
  prep_variants   JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_version INTEGER NOT NULL DEFAULT 1,
  sort_order      INTEGER NOT NULL DEFAULT 100,
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_content_topics_locale_scope CHECK (locale_scope IN ('all', 'en', 'zh')),
  CONSTRAINT chk_content_topics_prep_obj     CHECK (jsonb_typeof(prep_variants) = 'object')
);

ALTER TABLE public.content_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS content_topics_public_read ON public.content_topics;
CREATE POLICY content_topics_public_read
  ON public.content_topics
  FOR SELECT
  TO anon, authenticated
  USING (active = TRUE);

CREATE TABLE IF NOT EXISTS public.content_adhd_seeds (
  id              TEXT PRIMARY KEY,
  locale_scope    TEXT NOT NULL DEFAULT 'all',
  word_en         TEXT NOT NULL,
  word_zh         TEXT NOT NULL,
  emoji           TEXT NOT NULL,
  domain_en       TEXT NOT NULL,
  domain_zh       TEXT NOT NULL,
  starter_hint_en TEXT NOT NULL DEFAULT '',
  starter_hint_zh TEXT NOT NULL DEFAULT '',
  content_version INTEGER NOT NULL DEFAULT 1,
  sort_order      INTEGER NOT NULL DEFAULT 100,
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_content_seeds_locale_scope CHECK (locale_scope IN ('all', 'en', 'zh'))
);

ALTER TABLE public.content_adhd_seeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS content_adhd_seeds_public_read ON public.content_adhd_seeds;
CREATE POLICY content_adhd_seeds_public_read
  ON public.content_adhd_seeds
  FOR SELECT
  TO anon, authenticated
  USING (active = TRUE);

-- ============================================================================
-- 11. PRIVATE SECURITY DEFINER ATOMIC RPC FUNCTIONS
-- ============================================================================

-- 11A. Atomic distributed quota, burst limit, voice-pack debit, anti-AFK cap & global budget fuse
CREATE OR REPLACE FUNCTION private.check_and_consume_ai_quota(
  p_action            TEXT,               -- 'run_start' | 'stt_tick' | 'llm_tick'
  p_subject_key       TEXT,               -- 'user:<uuid>' | 'guest:<id>'
  p_user_id           UUID DEFAULT NULL,
  p_guest_id          TEXT DEFAULT NULL,
  p_tier              TEXT DEFAULT 'guest',
  p_mode              TEXT DEFAULT 'free',
  p_board_key         TEXT DEFAULT 'endless',
  p_run_id            UUID DEFAULT NULL,
  p_stt_seconds_delta INTEGER DEFAULT 0,
  p_burst_limit       INTEGER DEFAULT 30,
  p_global_max_runs   INTEGER DEFAULT 20000,
  p_global_max_llm    INTEGER DEFAULT 250000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now               TIMESTAMPTZ := NOW();
  v_day               DATE := (v_now AT TIME ZONE 'UTC')::DATE;
  v_win               TIMESTAMPTZ := date_trunc('minute', v_now);
  v_hits              INTEGER := 0;
  v_tier              TEXT := COALESCE(NULLIF(p_tier, ''), 'guest');
  v_daily_limit       INTEGER;
  v_weekly_limit      INTEGER;
  v_max_stt_sec       INTEGER;
  v_max_stt_calls     INTEGER;
  v_max_llm_calls     INTEGER;
  v_daily_plan_used   INTEGER := 0;
  v_weekly_plan_used  INTEGER := 0;
  v_lifetime_used     INTEGER := 0;
  v_pack_runs         INTEGER := 0;
  v_source            TEXT := 'plan';
  v_run_id            UUID;
  v_global_runs       INTEGER := 0;
  v_global_llm        INTEGER := 0;
  v_circuit_open      BOOLEAN := FALSE;
  v_sess              RECORD;
BEGIN
  -- 1. Resolve authoritative tier from user_entitlements when p_user_id is present
  IF p_user_id IS NOT NULL THEN
    SELECT
      CASE
        WHEN ue.tier IN ('plus', 'pro')
         AND (ue.plan_expires_at IS NULL OR ue.plan_expires_at > v_now)
        THEN ue.tier
        ELSE 'free'
      END,
      ue.voice_pack_runs
    INTO v_tier, v_pack_runs
    FROM public.user_entitlements ue
    WHERE ue.user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      v_tier := 'free';
      v_pack_runs := 0;
    END IF;
  END IF;

  -- Tier quota table (synchronized with src/config/plans.ts)
  IF v_tier = 'pro' THEN
    v_daily_limit := 25; v_weekly_limit := 120;
    v_max_stt_sec := 900; v_max_stt_calls := 135; v_max_llm_calls := 72;
  ELSIF v_tier = 'plus' THEN
    v_daily_limit := 12; v_weekly_limit := 50;
    v_max_stt_sec := 600; v_max_stt_calls := 90; v_max_llm_calls := 48;
  ELSIF v_tier = 'free' THEN
    v_daily_limit := 3; v_weekly_limit := 12;
    v_max_stt_sec := 600; v_max_stt_calls := 90; v_max_llm_calls := 48;
  ELSE
    v_tier := 'guest';
    v_daily_limit := 1; v_weekly_limit := 1;
    v_max_stt_sec := 600; v_max_stt_calls := 90; v_max_llm_calls := 48;
  END IF;

  -- 2. Minute burst rate limit (UNLOGGED table)
  INSERT INTO public.rate_limit_windows (bucket_key, window_start, hits)
  VALUES (p_action || ':' || p_subject_key, v_win, 1)
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET hits = public.rate_limit_windows.hits + 1
  RETURNING hits INTO v_hits;

  IF v_hits > GREATEST(1, p_burst_limit) THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'reason', 'RATE_LIMITED',
      'tier', v_tier,
      'voice_pack_runs', v_pack_runs
    );
  END IF;

  -- 3. Global daily budget fuse
  INSERT INTO public.global_daily_budget (day_utc)
  VALUES (v_day)
  ON CONFLICT (day_utc) DO NOTHING;

  SELECT total_runs, total_llm_calls, circuit_open
  INTO v_global_runs, v_global_llm, v_circuit_open
  FROM public.global_daily_budget
  WHERE day_utc = v_day
  FOR UPDATE;

  IF v_circuit_open
     OR (p_action = 'run_start' AND v_global_runs >= GREATEST(1, p_global_max_runs))
     OR (p_action = 'llm_tick' AND v_global_llm >= GREATEST(1, p_global_max_llm))
  THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'reason', 'GLOBAL_BUDGET_CIRCUIT_OPEN',
      'tier', v_tier,
      'voice_pack_runs', v_pack_runs
    );
  END IF;

  -- 4A. Mid-run STT / LLM anti-AFK hard cap check
  IF p_action IN ('stt_tick', 'llm_tick') THEN
    IF p_run_id IS NULL THEN
      RETURN jsonb_build_object('allowed', FALSE, 'reason', 'MISSING_RUN_ID', 'tier', v_tier);
    END IF;

    SELECT * INTO v_sess
    FROM public.run_sessions
    WHERE run_id = p_run_id
    FOR UPDATE;

    IF NOT FOUND OR v_sess.status <> 'active' THEN
      RETURN jsonb_build_object('allowed', FALSE, 'reason', 'INVALID_RUN_SESSION', 'tier', v_tier);
    END IF;

    IF p_action = 'stt_tick' THEN
      IF v_sess.stt_seconds_used + GREATEST(0, p_stt_seconds_delta) > v_max_stt_sec
         OR v_sess.stt_calls + 1 > v_max_stt_calls THEN
        RETURN jsonb_build_object(
          'allowed', FALSE,
          'reason', 'RUN_STT_CAP_EXCEEDED',
          'tier', v_tier,
          'stt_seconds_used', v_sess.stt_seconds_used,
          'max_stt_seconds', v_max_stt_sec
        );
      END IF;

      UPDATE public.run_sessions
      SET stt_seconds_used = stt_seconds_used + GREATEST(0, p_stt_seconds_delta),
          stt_calls = stt_calls + 1
      WHERE run_id = p_run_id;

      INSERT INTO public.usage_ledger (subject_key, day_utc, stt_seconds_used, stt_calls, updated_at)
      VALUES (p_subject_key, v_day, GREATEST(0, p_stt_seconds_delta), 1, v_now)
      ON CONFLICT (subject_key, day_utc)
      DO UPDATE SET
        stt_seconds_used = public.usage_ledger.stt_seconds_used + GREATEST(0, p_stt_seconds_delta),
        stt_calls = public.usage_ledger.stt_calls + 1,
        updated_at = v_now;

      UPDATE public.global_daily_budget
      SET total_stt_seconds = total_stt_seconds + GREATEST(0, p_stt_seconds_delta),
          updated_at = v_now
      WHERE day_utc = v_day;

      RETURN jsonb_build_object(
        'allowed', TRUE,
        'tier', v_tier,
        'stt_seconds_used', v_sess.stt_seconds_used + GREATEST(0, p_stt_seconds_delta),
        'max_stt_seconds', v_max_stt_sec
      );
    ELSE
      IF v_sess.llm_calls + 1 > v_max_llm_calls THEN
        RETURN jsonb_build_object(
          'allowed', FALSE,
          'reason', 'RUN_LLM_CAP_EXCEEDED',
          'tier', v_tier,
          'llm_calls', v_sess.llm_calls,
          'max_llm_calls', v_max_llm_calls
        );
      END IF;

      UPDATE public.run_sessions
      SET llm_calls = llm_calls + 1,
          ai_turns_verified = ai_turns_verified + 1
      WHERE run_id = p_run_id;

      INSERT INTO public.usage_ledger (subject_key, day_utc, llm_calls, updated_at)
      VALUES (p_subject_key, v_day, 1, v_now)
      ON CONFLICT (subject_key, day_utc)
      DO UPDATE SET
        llm_calls = public.usage_ledger.llm_calls + 1,
        updated_at = v_now;

      UPDATE public.global_daily_budget
      SET total_llm_calls = total_llm_calls + 1,
          updated_at = v_now
      WHERE day_utc = v_day;

      RETURN jsonb_build_object(
        'allowed', TRUE,
        'tier', v_tier,
        'llm_calls', v_sess.llm_calls + 1,
        'max_llm_calls', v_max_llm_calls
      );
    END IF;
  END IF;

  -- 4B. Run start quota check (daily + 7-day rolling plan pool, then voice_pack_runs)
  PERFORM pg_advisory_xact_lock(hashtext('quota:' || p_subject_key));

  SELECT COALESCE(SUM(plan_runs_used), 0)
  INTO v_daily_plan_used
  FROM public.usage_ledger
  WHERE subject_key = p_subject_key AND day_utc = v_day;

  SELECT COALESCE(SUM(plan_runs_used), 0)
  INTO v_weekly_plan_used
  FROM public.usage_ledger
  WHERE subject_key = p_subject_key AND day_utc >= (v_day - INTERVAL '6 days')::DATE;

  IF v_tier = 'guest' THEN
    SELECT COALESCE(SUM(plan_runs_used), 0)
    INTO v_lifetime_used
    FROM public.usage_ledger
    WHERE subject_key = p_subject_key;

    IF v_lifetime_used >= 1 THEN
      RETURN jsonb_build_object(
        'allowed', FALSE,
        'reason', 'GUEST_TRIAL_EXHAUSTED',
        'tier', v_tier,
        'remaining_daily', 0,
        'remaining_weekly', 0,
        'voice_pack_runs', 0
      );
    END IF;
    v_source := 'guest_trial';
  ELSE
    IF v_daily_plan_used < v_daily_limit AND v_weekly_plan_used < v_weekly_limit THEN
      v_source := 'plan';
    ELSIF p_user_id IS NOT NULL AND v_pack_runs > 0 THEN
      v_source := 'voice_pack';
      UPDATE public.user_entitlements
      SET voice_pack_runs = voice_pack_runs - 1,
          updated_at = v_now
      WHERE user_id = p_user_id AND voice_pack_runs > 0
      RETURNING voice_pack_runs INTO v_pack_runs;
    ELSE
      RETURN jsonb_build_object(
        'allowed', FALSE,
        'reason', CASE WHEN v_daily_plan_used >= v_daily_limit THEN 'DAILY_QUOTA_EXCEEDED' ELSE 'WEEKLY_QUOTA_EXCEEDED' END,
        'tier', v_tier,
        'remaining_daily', GREATEST(0, v_daily_limit - v_daily_plan_used),
        'remaining_weekly', GREATEST(0, v_weekly_limit - v_weekly_plan_used),
        'voice_pack_runs', v_pack_runs
      );
    END IF;
  END IF;

  -- Record consumption separately for plan vs voice_pack
  IF v_source = 'voice_pack' THEN
    INSERT INTO public.usage_ledger (subject_key, day_utc, pack_runs_used, updated_at)
    VALUES (p_subject_key, v_day, 1, v_now)
    ON CONFLICT (subject_key, day_utc)
    DO UPDATE SET
      pack_runs_used = public.usage_ledger.pack_runs_used + 1,
      updated_at = v_now;
  ELSE
    INSERT INTO public.usage_ledger (subject_key, day_utc, plan_runs_used, updated_at)
    VALUES (p_subject_key, v_day, 1, v_now)
    ON CONFLICT (subject_key, day_utc)
    DO UPDATE SET
      plan_runs_used = public.usage_ledger.plan_runs_used + 1,
      updated_at = v_now;
    v_daily_plan_used := v_daily_plan_used + 1;
    v_weekly_plan_used := v_weekly_plan_used + 1;
  END IF;

  v_run_id := COALESCE(p_run_id, gen_random_uuid());

  INSERT INTO public.run_sessions (
    run_id, subject_key, user_id, guest_id, tier, mode, board_key, quota_source, status
  )
  VALUES (
    v_run_id, p_subject_key, p_user_id, p_guest_id, v_tier, p_mode, p_board_key, v_source, 'active'
  );

  UPDATE public.global_daily_budget
  SET total_runs = total_runs + 1,
      updated_at = v_now
  WHERE day_utc = v_day;

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'source', v_source,
    'run_id', v_run_id,
    'tier', v_tier,
    'remaining_daily', GREATEST(0, v_daily_limit - v_daily_plan_used),
    'remaining_weekly', GREATEST(0, v_weekly_limit - v_weekly_plan_used),
    'voice_pack_runs', v_pack_runs
  );
END;
$$;

REVOKE ALL ON FUNCTION private.check_and_consume_ai_quota(
  TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, UUID, INTEGER, INTEGER, INTEGER, INTEGER
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.check_and_consume_ai_quota(
  TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, UUID, INTEGER, INTEGER, INTEGER, INTEGER
) TO service_role;

-- 11B. Atomic Guest-to-User Leaderboard & Run-Session Claim RPC
CREATE OR REPLACE FUNCTION private.claim_guest_entries(
  p_guest_id TEXT,
  p_user_id  UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claimed_count INTEGER := 0;
BEGIN
  IF p_guest_id IS NULL OR char_length(trim(p_guest_id)) < 4 OR p_user_id IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.leaderboard_entries
  SET user_id = p_user_id::TEXT
  WHERE guest_id = p_guest_id
    AND user_id IS NULL;

  GET DIAGNOSTICS v_claimed_count = ROW_COUNT;

  UPDATE public.run_sessions
  SET user_id = p_user_id
  WHERE guest_id = p_guest_id
    AND user_id IS NULL;

  RETURN v_claimed_count;
END;
$$;

REVOKE ALL ON FUNCTION private.claim_guest_entries(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.claim_guest_entries(TEXT, UUID) TO service_role;
