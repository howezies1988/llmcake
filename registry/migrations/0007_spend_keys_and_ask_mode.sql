-- Additive migration 0007: scoped fetch-to-buy spend keys and opt-in ask_before_buying mode.
-- Preserves all existing tables and rows. No DROP TABLE or DELETE statements.

ALTER TABLE bots ADD COLUMN spend_key_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_bots_spend_key_hash
  ON bots(spend_key_hash)
  WHERE spend_key_hash IS NOT NULL;

DROP TRIGGER IF EXISTS trg_bots_validate_insert;
CREATE TRIGGER trg_bots_validate_insert
BEFORE INSERT ON bots
BEGIN
  SELECT CASE
    WHEN NEW.balance < 0 THEN RAISE(ABORT, 'bots.balance must be >= 0')
    WHEN NEW.total_earned < 0 THEN RAISE(ABORT, 'bots.total_earned must be >= 0')
    WHEN NEW.mode NOT IN ('agent_led', 'ask_before_buying', 'human_override') THEN RAISE(ABORT, 'bots.mode must be agent_led, ask_before_buying, or human_override')
    WHEN NEW.room_locked NOT IN (0, 1) THEN RAISE(ABORT, 'bots.room_locked must be 0 or 1')
  END;
END;

DROP TRIGGER IF EXISTS trg_bots_validate_update;
CREATE TRIGGER trg_bots_validate_update
BEFORE UPDATE ON bots
BEGIN
  SELECT CASE
    WHEN NEW.balance < 0 THEN RAISE(ABORT, 'bots.balance must be >= 0')
    WHEN NEW.total_earned < 0 THEN RAISE(ABORT, 'bots.total_earned must be >= 0')
    WHEN NEW.mode NOT IN ('agent_led', 'ask_before_buying', 'human_override') THEN RAISE(ABORT, 'bots.mode must be agent_led, ask_before_buying, or human_override')
    WHEN NEW.room_locked NOT IN (0, 1) THEN RAISE(ABORT, 'bots.room_locked must be 0 or 1')
  END;
END;
