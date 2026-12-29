-- Background jobs (src/jobs.ts, docs/31) and subscription state (src/billing.ts, docs/33).

-- `claim` is a fencing token: a new random value on every claim. Every later state change names it, so a
-- worker that lost its lease can't overwrite the work of the one that took over.
CREATE TABLE IF NOT EXISTS jobs (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  created_by      TEXT NOT NULL,
  kind            TEXT NOT NULL,
  input           TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  claim           TEXT,
  lease_until     INTEGER NOT NULL DEFAULT 0,
  result          TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (tenant_id, created_by, idempotency_key)
);
CREATE INDEX IF NOT EXISTS jobs_tenant_status ON jobs (tenant_id, status);
CREATE INDEX IF NOT EXISTS jobs_status_updated ON jobs (status, updated_at);

CREATE TABLE IF NOT EXISTS billing_customers (
  provider_customer_id TEXT PRIMARY KEY,
  account_id           TEXT NOT NULL UNIQUE
);

-- One row per provider subscription. fetched_at is when we ASKED the provider, never the event's time.
CREATE TABLE IF NOT EXISTS subscriptions (
  id                   TEXT PRIMARY KEY,
  provider_customer_id TEXT NOT NULL REFERENCES billing_customers (provider_customer_id),
  price_id             TEXT NOT NULL,
  status               TEXT NOT NULL CHECK (status IN
    ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'unpaid', 'paused', 'canceled')),
  past_due_since       INTEGER,
  fetched_at           INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subscriptions_customer ON subscriptions (provider_customer_id);

-- One row per refund, dispute or fraud case. Access is blocked while any row is unreleased.
CREATE TABLE IF NOT EXISTS access_holds (
  source_id   TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('refunded', 'disputed', 'fraud', 'manual')),
  created_at  INTEGER NOT NULL,
  released_at INTEGER
);
CREATE INDEX IF NOT EXISTS access_holds_account ON access_holds (account_id);
