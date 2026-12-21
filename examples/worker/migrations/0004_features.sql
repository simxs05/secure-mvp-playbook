-- Features everyone builds (docs/feature-threats/): team invites and API keys.

-- Who belongs to which tenant, with which role. Role order: member < admin < owner.
CREATE TABLE IF NOT EXISTS memberships (
  tenant_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('member', 'admin', 'owner')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, user_id)
);

-- Team invites: the token is stored only as a SHA-256 hash, bound to one email and one tenant,
-- expires, and can be accepted once. `id` is a public handle for listing and revoking, not a secret.
CREATE TABLE IF NOT EXISTS invites (
  id          TEXT PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  tenant_id   TEXT NOT NULL,
  email       TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('member', 'admin', 'owner')),
  invited_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  accepted_at INTEGER,
  accepted_by TEXT,
  revoked_at  INTEGER
);
CREATE INDEX IF NOT EXISTS invites_tenant_email ON invites (tenant_id, email);

-- API keys: "smp_<id>_<secret>". The id is a public lookup prefix; only the SHA-256 of the secret is stored.
-- Scopes are a space-separated allowlist. Revoked keys keep their row so the audit trail still resolves.
CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  name         TEXT NOT NULL,
  secret_hash  TEXT NOT NULL,
  scopes       TEXT NOT NULL,
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER,
  last_used_at INTEGER,
  revoked_at   INTEGER
);
CREATE INDEX IF NOT EXISTS api_keys_tenant ON api_keys (tenant_id);
