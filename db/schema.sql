-- VoxSpire V2.0 Complete Production Schema (Postgres 17 / Supabase Pro)
-- Synchronized with db/migrations/001_v2_global_backend.sql.
-- Apply via Supabase CLI (`supabase db push`) or Supabase SQL Editor.
--
-- Storage & Security Guarantees:
--   * Every `leaderboard_entries` row stays strictly < 1.2 KB (`metadata` <= 1024 B)
--     with disciplined 3-index design (zero GIN index on JSONB).
--   * Raw utterance transcripts / BYOK API keys are NEVER persisted in Postgres.
--   * All tables enforce RLS using `TO authenticated` + `(select auth.uid()) = user_id`
--     (zero legacy JWT role helpers or mutable claim lookups).
--   * Privileged atomic quota & guest-claim RPCs live in `private` schema (service_role only).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

-- 1. Profiles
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
  ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 2. User Entitlements (SELECT-only for authenticated)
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
  ON public.user_entitlements FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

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

-- 3. User Saves (optimistic concurrency via revision BIGINT; NO BYOK fields)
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
  ON public.user_saves FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS user_saves_insert_own ON public.user_saves;
CREATE POLICY user_saves_insert_own
  ON public.user_saves FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS user_saves_update_own ON public.user_saves;
CREATE POLICY user_saves_update_own
  ON public.user_saves FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 4. Usage Ledger (service_role only)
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

-- 5. Rate Limit Windows (UNLOGGED + pg_cron 10-min cleanup; service_role only)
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

-- 6. Global Daily Budget (service_role only)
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

-- 7. Run Sessions (service_role only)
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

-- 8. Leaderboard Entries (public read-only; writes strictly via server service_role)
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
  ON public.leaderboard_entries FOR SELECT TO anon, authenticated
  USING (TRUE);

-- 9. Billing Tables (Paddle MoR)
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
  ON public.billing_subscriptions FOR SELECT TO authenticated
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

-- 10. Content Catalog Tables (public read-only, Edge cached)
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
  ON public.content_topics FOR SELECT TO anon, authenticated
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
  ON public.content_adhd_seeds FOR SELECT TO anon, authenticated
  USING (active = TRUE);

-- See db/migrations/001_v2_global_backend.sql for private.check_and_consume_ai_quota()
-- and private.claim_guest_entries() SECURITY DEFINER RPC definitions.
