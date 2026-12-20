-- Sessions: only the hash of the session ID is stored.
CREATE TABLE IF NOT EXISTS sessions (
  id_hash      TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL,
  csrf_token   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key    TEXT NOT NULL,
  window INTEGER NOT NULL,
  count  INTEGER NOT NULL,
  PRIMARY KEY (key, window)
);

CREATE TABLE IF NOT EXISTS spend (
  day   TEXT NOT NULL,
  usd   REAL NOT NULL,
  label TEXT NOT NULL,
  at    INTEGER NOT NULL
);

-- Append-only audit log: the app user has INSERT only; no UPDATE/DELETE code paths.
CREATE TABLE IF NOT EXISTS audit_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,
  actor   TEXT NOT NULL,
  action  TEXT NOT NULL,
  target  TEXT,
  ip      TEXT
);

-- Newsletter subscribers. Confirmation tokens are stored only as hashes.
CREATE TABLE IF NOT EXISTS subscribers (
  email          TEXT PRIMARY KEY,
  status         TEXT NOT NULL CHECK (status IN ('pending', 'active', 'unsubscribed', 'complained', 'bounced')),
  token_hash     TEXT,
  token_expires  INTEGER,
  created_at     INTEGER NOT NULL,
  confirmed_at   INTEGER
);

-- Admin users and single-use magic links.
CREATE TABLE IF NOT EXISTS admins (
  id     TEXT PRIMARY KEY,
  email  TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS magic_links (
  token_hash TEXT PRIMARY KEY,
  admin_id   TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);

-- Webhook idempotency: each provider event is processed once.
CREATE TABLE IF NOT EXISTS webhook_events (
  id          TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL
);

-- Mock mode only: outgoing email is written here instead of being sent.
CREATE TABLE IF NOT EXISTS outbox (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,
  to_addr TEXT NOT NULL,
  subject TEXT NOT NULL,
  body    TEXT NOT NULL
);
