-- Skydive AI: measurement events (browser reports from /api/_site/events, and
-- the Worker's own server-only rows). Additive only: table and indexes, no
-- deletion trigger — the 90-day cleanup is a separate, explicitly authorized
-- step and is never a side effect of an event insert.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events(occurred_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events(name);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_sid ON shipsite_events(sid);
