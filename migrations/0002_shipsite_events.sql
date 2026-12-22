-- Site events (lib/shipsite-events.ts → POST /api/_site/events).
-- Additive only: a table and its indexes, nothing else. No trigger, and no
-- scheduled cleanup here: a 90-day purge of shipsite_events is the owner's own
-- decision and is never a side effect of inserting an event.
--
-- Written IF NOT EXISTS: both databases already carry this table from an earlier
-- setup, and this file records it so a fresh database of either environment gets
-- the same schema.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events(name);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_sid ON shipsite_events(sid);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events(occurred_at);
