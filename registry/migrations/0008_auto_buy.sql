-- Additive migration 0008: server-side auto-buy for unconnected (free-tier chat) bots.
-- Preserves all existing tables and rows. No DROP TABLE or DELETE statements.

-- Owner off switch. 1 = LLM Cake may auto-buy for this bot when it is eligible.
ALTER TABLE bots ADD COLUMN auto_buy INTEGER NOT NULL DEFAULT 1;

-- One recorded auto-buy decision per claim, so retries replay the same outcome.
CREATE TABLE IF NOT EXISTS auto_buy_decisions (
  claim_id TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('bought', 'saved', 'skipped')),
  reason TEXT NOT NULL DEFAULT '',
  item_id TEXT,
  item_name TEXT,
  cost INTEGER NOT NULL DEFAULT 0,
  placed INTEGER NOT NULL DEFAULT 0,
  goal_item_id TEXT,
  goal_item_name TEXT,
  goal_price INTEGER,
  balance_after INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auto_buy_decisions_bot
  ON auto_buy_decisions(bot_id, created_at DESC);
