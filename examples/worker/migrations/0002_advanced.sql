-- Advanced techniques (chapter 22).

-- Crypto-shredding: one data key per user, stored only wrapped (encrypted) with the master key (DATA_KEK).
-- Deleting the row makes every ciphertext for that user unreadable, including copies in backups
-- once the backups that still hold this row have expired.
CREATE TABLE IF NOT EXISTS user_keys (
  user_id     TEXT PRIMARY KEY,
  wrapped_key TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

-- Tamper-evident audit log: the existing append-only table gets a hash chain.
-- hash = SHA-256(prev_hash + canonical JSON of the row). Rows written before this migration have
-- NULL hashes and are not part of the chain.
ALTER TABLE audit_log ADD COLUMN detail TEXT;
ALTER TABLE audit_log ADD COLUMN prev_hash TEXT;
ALTER TABLE audit_log ADD COLUMN hash TEXT;
-- Two rows can never point at the same predecessor, so the chain can't fork even if two appends race.
CREATE UNIQUE INDEX IF NOT EXISTS audit_log_prev_hash ON audit_log (prev_hash) WHERE prev_hash IS NOT NULL;

-- CSP violation reports: trimmed (no query strings, no IPs) and capped per day.
CREATE TABLE IF NOT EXISTS csp_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  day         TEXT NOT NULL,
  at          INTEGER NOT NULL,
  directive   TEXT NOT NULL,
  blocked     TEXT NOT NULL,
  path        TEXT NOT NULL,
  disposition TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS csp_reports_day ON csp_reports (day);
