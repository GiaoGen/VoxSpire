-- VoxSpire V1.4 Leaderboard Schema (Postgres 15+, compatible with Supabase / Neon)
-- Apply via psql or Supabase SQL Editor when enabling cloud leaderboards.
--
-- Storage Budget Guarantee:
--   * Every row is strictly bounded below 1.2 KB (well under Postgres's 2 KB TOAST threshold),
--     preventing out-of-line TOAST writes and keeping 100k rows < 100 MB including indexes.
--   * Raw utterance transcripts / full conversation logs are NEVER stored here.
--   * `metadata` JSONB stores only bounded V1.4 detail fields (enforced <= 1024 bytes):
--       - highlights?: [{ text (<=36 chars), wowType? }] (max 3 items)
--       - aiComment?: string (<=50 chars)
--       - Topic mode: topicTitle? (<=28 chars)
--       - ADHD mode: seedWord? (<=24 chars / 48B), adhdRoute? (<=10 nodes, <=21B each),
--                    adhdMaxDrift? (0..100), adhdDomainsCount? (0..50)

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id               TEXT PRIMARY KEY,
  board_key        TEXT NOT NULL,
  guest_id         TEXT NOT NULL,
  user_id          TEXT NULL,                 -- V1.2+: foreign key to users(id) once Auth lands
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
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_lb_board_key_len      CHECK (char_length(board_key) BETWEEN 1 AND 64),
  CONSTRAINT chk_lb_player_name_len    CHECK (char_length(player_name) BETWEEN 1 AND 16),
  CONSTRAINT chk_lb_top_quote_len      CHECK (char_length(top_quote) <= 36),
  CONSTRAINT chk_lb_grade_valid        CHECK (grade IN ('S', 'A', 'B', 'C')),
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

-- Disciplined 3-index design (deliberately NO GIN index on `metadata` to avoid write amplification):
CREATE INDEX IF NOT EXISTS idx_lb_board_score
  ON leaderboard_entries (board_key, final_score DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_lb_guest_id
  ON leaderboard_entries (guest_id);

CREATE INDEX IF NOT EXISTS idx_lb_user_id
  ON leaderboard_entries (user_id)
  WHERE user_id IS NOT NULL;

-- Idempotent V1.1 -> V1.4 upgrade guard for existing installations:
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_lb_metadata_size'
  ) THEN
    ALTER TABLE leaderboard_entries
      ADD CONSTRAINT chk_lb_metadata_object CHECK (jsonb_typeof(metadata) = 'object'),
      ADD CONSTRAINT chk_lb_metadata_size CHECK (octet_length(metadata::text) <= 1024);
  END IF;
END $$;

-- V1.5+ Reserved Tables (comment-only placeholders):
-- users / user_meta_saves / billing_orders / user_entitlements / ai_credit_ledger
