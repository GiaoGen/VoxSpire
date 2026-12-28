-- VoxSpire V1.1 Leaderboard Schema (Postgres 15+, compatible with Supabase / Neon)
-- Apply via psql or Supabase SQL Editor when enabling cloud leaderboards.

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id               TEXT PRIMARY KEY,
  board_key        TEXT NOT NULL,
  guest_id         TEXT NOT NULL,
  user_id          TEXT NULL,                 -- V1.2: foreign key to users(id) once Auth lands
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
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lb_board_score
  ON leaderboard_entries (board_key, final_score DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_lb_guest_id
  ON leaderboard_entries (guest_id);

CREATE INDEX IF NOT EXISTS idx_lb_user_id
  ON leaderboard_entries (user_id)
  WHERE user_id IS NOT NULL;

-- V1.2 Reserved Tables (comment-only placeholders in V1.1):
-- users / user_meta_saves / billing_orders / user_entitlements / ai_credit_ledger
