-- Additive migration 0004: per-bot self-registration agent tokens & per-bot action rate limits.
-- Preserves all existing tables, rows, and /v1/* registry behavior. No DROP or DELETE statements.

ALTER TABLE bots ADD COLUMN agent_token_hash TEXT;

CREATE TABLE IF NOT EXISTS bot_rate_limits (
  bot_id TEXT NOT NULL,
  bucket_ts INTEGER NOT NULL,
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bot_rate_limits_bot_ts
  ON bot_rate_limits(bot_id, bucket_ts);
