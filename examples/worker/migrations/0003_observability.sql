-- Monitoring (chapter 13, src/observability.ts).

-- One row per alert kind: when it was last sent, and how many were suppressed since.
-- The cooldown is claimed with one conditional upsert, so a flood of events sends one alert.
CREATE TABLE IF NOT EXISTS alert_state (
  kind         TEXT PRIMARY KEY,
  last_sent_at INTEGER NOT NULL,
  suppressed   INTEGER NOT NULL DEFAULT 0
);

-- 5xx responses per minute (epoch minute). The error-spike alert sums the last five rows.
-- Rows older than an hour are deleted as new ones arrive. No request data is stored.
CREATE TABLE IF NOT EXISTS error_counts (
  minute INTEGER PRIMARY KEY,
  count  INTEGER NOT NULL
);
