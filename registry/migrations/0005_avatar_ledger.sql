-- Migration 0005: add 'avatar' events to the existing ledger.
-- SQLite cannot alter a CHECK constraint in place. Copy every existing row,
-- preserving row order, and recreate the ledger with 'avatar' added.
CREATE TABLE ledger_0005 (
  id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('claim', 'buy', 'redecorate', 'mode_change', 'avatar')),
  item_id TEXT,
  cost INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT NOT NULL CHECK (decided_by IN ('agent', 'human', 'system')),
  request_id TEXT,
  claim_id TEXT,
  metadata_json TEXT,
  ts INTEGER NOT NULL,
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE
);

INSERT INTO ledger_0005 (rowid, id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts)
SELECT rowid, id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts
FROM ledger;

DROP TABLE ledger;
ALTER TABLE ledger_0005 RENAME TO ledger;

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
