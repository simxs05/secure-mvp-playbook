-- AI features (docs/09-ai-features.md): documents a model may retrieve from, per tenant.

-- Every row belongs to exactly one tenant. The key includes tenant_id, so two tenants can use the same
-- document id without colliding, and every lookup has to name the tenant. `embedding` is an optional JSON
-- array of numbers stored with the row; retrieval always filters by tenant_id in the SQL itself
-- (examples/worker/src/rag.ts), never in the prompt or after the search.
CREATE TABLE IF NOT EXISTS rag_documents (
  tenant_id  TEXT NOT NULL,
  id         TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  embedding  TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
