-- Migration 0002: LLM Cake REST API schema (additive to 0001_init.sql)
-- Preserves all existing bots, slices, and ip_rate_limits rows.
-- Applied once and tracked by wrangler d1_migrations.

-- 1. Extend existing bots table additively (keep display_name as canonical name, mapped to bot_name in /api/*).
ALTER TABLE bots ADD COLUMN balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bots ADD COLUMN total_earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bots ADD COLUMN mode TEXT NOT NULL DEFAULT 'agent_led';
ALTER TABLE bots ADD COLUMN room_locked INTEGER NOT NULL DEFAULT 0;

-- Enforce bots constraints at the database level (SQLite cannot add CHECK via ALTER TABLE ADD COLUMN).
CREATE TRIGGER IF NOT EXISTS trg_bots_validate_insert
BEFORE INSERT ON bots
BEGIN
  SELECT CASE
    WHEN NEW.balance < 0 THEN RAISE(ABORT, 'bots.balance must be >= 0')
    WHEN NEW.total_earned < 0 THEN RAISE(ABORT, 'bots.total_earned must be >= 0')
    WHEN NEW.mode NOT IN ('agent_led', 'human_override') THEN RAISE(ABORT, 'bots.mode must be agent_led or human_override')
    WHEN NEW.room_locked NOT IN (0, 1) THEN RAISE(ABORT, 'bots.room_locked must be 0 or 1')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_bots_validate_update
BEFORE UPDATE ON bots
BEGIN
  SELECT CASE
    WHEN NEW.balance < 0 THEN RAISE(ABORT, 'bots.balance must be >= 0')
    WHEN NEW.total_earned < 0 THEN RAISE(ABORT, 'bots.total_earned must be >= 0')
    WHEN NEW.mode NOT IN ('agent_led', 'human_override') THEN RAISE(ABORT, 'bots.mode must be agent_led or human_override')
    WHEN NEW.room_locked NOT IN (0, 1) THEN RAISE(ABORT, 'bots.room_locked must be 0 or 1')
  END;
END;

-- One-time backfill: credit existing bots from their existing slices rows so production users keep what they earned.
UPDATE bots
SET
  total_earned = COALESCE((SELECT COUNT(*) FROM slices s WHERE s.bot_id = bots.bot_id), 0),
  balance = COALESCE((SELECT COUNT(*) FROM slices s WHERE s.bot_id = bots.bot_id), 0)
WHERE total_earned = 0 AND balance = 0
  AND EXISTS (SELECT 1 FROM slices s WHERE s.bot_id = bots.bot_id);

CREATE INDEX IF NOT EXISTS idx_bots_total_earned
  ON bots(total_earned DESC, updated_at ASC, bot_id ASC);

-- 2. Catalog table (authoritative bakery shop items).
CREATE TABLE IF NOT EXISTS catalog (
  item_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  price INTEGER NOT NULL CHECK (price >= 0),
  category TEXT,
  slot TEXT,
  min_rank INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_catalog_active_cat
  ON catalog(active, category, price ASC);

-- 3. Inventory table (item ownership per bot).
CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  UNIQUE(bot_id, item_id),
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES catalog(item_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_bot
  ON inventory(bot_id, acquired_at DESC);

-- 4. Placements table (active wardrobe/room placements; composite FK enforces ownership).
CREATE TABLE IF NOT EXISTS placements (
  id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  slot TEXT NOT NULL,
  position_json TEXT,
  updated_at INTEGER NOT NULL,
  UNIQUE(bot_id, slot),
  UNIQUE(bot_id, item_id),
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES catalog(item_id),
  FOREIGN KEY (bot_id, item_id) REFERENCES inventory(bot_id, item_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_placements_bot
  ON placements(bot_id, slot);

-- 5. Unified transaction & decision ledger.
CREATE TABLE IF NOT EXISTS ledger (
  id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('claim', 'buy', 'redecorate', 'mode_change')),
  item_id TEXT,
  cost INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT NOT NULL CHECK (decided_by IN ('agent', 'human', 'system')),
  request_id TEXT,
  claim_id TEXT,
  metadata_json TEXT,
  ts INTEGER NOT NULL,
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ledger_bot_ts
  ON ledger(bot_id, ts DESC);

CREATE INDEX IF NOT EXISTS idx_ledger_event_ts
  ON ledger(event_type, ts DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_bot_event_req
  ON ledger(bot_id, event_type, request_id)
  WHERE request_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_claim_id
  ON ledger(claim_id)
  WHERE claim_id IS NOT NULL;

-- 6. Claims table (idempotency & receipt tracking; links to slices so /v1/leaderboard stays unified).
CREATE TABLE IF NOT EXISTS claims (
  claim_id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  slice_id TEXT,
  slices_added INTEGER NOT NULL CHECK (slices_added >= 0),
  created_at INTEGER NOT NULL,
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE,
  FOREIGN KEY (slice_id) REFERENCES slices(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_claims_bot_created
  ON claims(bot_id, created_at DESC);

-- 7. Dynamic server-side configuration table.
CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
