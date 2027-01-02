-- Additive migration 0006: device-code pairings for zero-friction bot onboarding.
-- Preserves all existing tables and rows. No DROP or DELETE statements.

CREATE TABLE IF NOT EXISTS device_pairings (
  device_code_hash TEXT PRIMARY KEY,
  user_code TEXT NOT NULL UNIQUE,
  bot_id TEXT NOT NULL,
  bot_name TEXT NOT NULL,
  assistant_kind TEXT NOT NULL DEFAULT 'custom',
  harness TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  owner_key_hash TEXT,
  issued_token TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  approved_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_device_pairings_expires
  ON device_pairings(expires_at);
