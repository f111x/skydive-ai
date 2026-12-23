-- Skydive AI: the platform's measurement record, shipsite_events
-- (plan/owner-accounts.md, "Events").
--
-- Additive: the table and its index only. The table is add-only by design — no
-- trigger deletes from it, and the contract's 90-day cleanup is a separate,
-- separately-authorized step that never rides on this migration.
--
-- sid is added exactly once, here, as part of the table's own CREATE: there is
-- no older shipsite_events schema to ALTER, so an ALTER backfill would be
-- wrong.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);

CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events(occurred_at);
