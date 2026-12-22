-- Hardening after review (CHANGELOG, Unreleased).

-- Single-use AI approval tokens (src/ai-tools.ts, d1ApprovalConsumer): the primary key makes the claim
-- atomic, so a replayed token loses. Rows are deleted by the retention job once the token has expired.
CREATE TABLE IF NOT EXISTS used_approvals (
  jti        TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

-- Audit-chain checkpoint (src/audit-log.ts): the id and hash of the last row the 30-minute check verified,
-- so it only walks rows added since. The daily run still verifies the whole chain from the start.
CREATE TABLE IF NOT EXISTS audit_checkpoint (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  last_id INTEGER NOT NULL,
  hash    TEXT NOT NULL,
  at      INTEGER NOT NULL
);

-- The retention job deletes webhook ids by age; without this index that is a full scan.
CREATE INDEX IF NOT EXISTS webhook_events_received ON webhook_events (received_at);
