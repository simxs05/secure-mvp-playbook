/**
 * API keys for customers and integrations (docs/feature-threats/api-keys.md).
 *
 * Format: smp_<id>_<secret>
 *  - <id>: 12 hex characters, public. It is the lookup key and what the UI shows ("smp_3f9a…"), so
 *    people can tell keys apart and secret scanners can recognise the format.
 *  - <secret>: 256 random bits. Only its SHA-256 is stored. A fast hash is fine here because the secret
 *    is high-entropy and random; passwords would need a slow KDF.
 * The full key is returned once, at creation, and never again. Keys are scoped to an allowlist,
 * belong to one tenant, can expire, can be revoked, and record when they were last used.
 * Only a tenant admin or owner can create or revoke a tenant's keys (checked against memberships, the
 * same rule as invites): a key acts for the whole tenant, so creating one is an admin action.
 */
import { appendAudit } from "./audit-log";
import { randomToken, sha256Hex, timingSafeEqual } from "./crypto";
import type { Env } from "./env";
import { ROLE_RANK, type Role } from "./invites";

/** Roles below this can't create or revoke keys. */
const MIN_KEY_ADMIN_RANK = ROLE_RANK.admin;

async function canManageKeys(db: D1Database, tenantId: string, userId: string): Promise<boolean> {
  const row = await db.prepare("SELECT role FROM memberships WHERE tenant_id = ?1 AND user_id = ?2").bind(tenantId, userId).first<{ role: Role }>();
  return !!row && Object.hasOwn(ROLE_RANK, row.role) && ROLE_RANK[row.role] >= MIN_KEY_ADMIN_RANK;
}

export const API_KEY_SCOPES = ["subscribers:read", "subscribers:write", "exports:create"] as const;
export type Scope = (typeof API_KEY_SCOPES)[number];
const KEY_RE = /^smp_([0-9a-f]{12})_([A-Za-z0-9_-]{43})$/;
/** last_used_at is written at most once per minute per key, so a busy key doesn't turn every read into a write. */
export const LAST_USED_RESOLUTION_MS = 60 * 1000;

function hexId(bytes = 6): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const isScope = (s: unknown): s is Scope => typeof s === "string" && (API_KEY_SCOPES as readonly string[]).includes(s);

/** Creates a key. The returned `key` is the only copy: show it once and tell the user to store it. */
export async function createApiKey(
  env: Env,
  input: { tenantId: string; name: string; scopes: string[]; createdBy: string; expiresAt?: number | null },
  now = Date.now(),
): Promise<{ ok: true; id: string; key: string } | { ok: false; error: "invalid_scopes" | "invalid_name" | "forbidden" }> {
  const scopes = [...new Set(input.scopes)];
  if (scopes.length === 0 || !scopes.every(isScope)) return { ok: false, error: "invalid_scopes" };
  const name = String(input.name ?? "").trim();
  if (name.length < 1 || name.length > 64) return { ok: false, error: "invalid_name" };
  // `createdBy` must come from the session, never the request body.
  if (!(await canManageKeys(env.DB, input.tenantId, input.createdBy))) return { ok: false, error: "forbidden" };
  const id = hexId();
  const secret = randomToken();
  await env.DB.prepare(
    "INSERT INTO api_keys (id, tenant_id, name, secret_hash, scopes, created_by, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
  )
    .bind(id, input.tenantId, name, await sha256Hex(secret), scopes.join(" "), input.createdBy, now, input.expiresAt ?? null)
    .run();
  await appendAudit(env, { actor: input.createdBy, action: "api_key.created", target: id, detail: { tenant: input.tenantId, scopes } });
  return { ok: true, id, key: `smp_${id}_${secret}` };
}

export type ApiKeyCheck =
  | { ok: true; keyId: string; tenantId: string; scopes: Scope[] }
  | { ok: false; status: 401 | 403; error: "invalid_key" | "insufficient_scope" };

/**
 * Verifies a presented key and the scope the endpoint needs. Unknown, malformed, wrong, revoked and expired
 * keys all get the same 401; a valid key without the scope gets 403.
 */
export async function verifyApiKey(env: Env, presented: string | null, required: Scope, now = Date.now()): Promise<ApiKeyCheck> {
  const invalid = { ok: false, status: 401, error: "invalid_key" } as const;
  const m = (presented ?? "").match(KEY_RE);
  if (!m) return invalid;
  const [, id, secret] = m;
  const row = await env.DB.prepare("SELECT tenant_id, secret_hash, scopes, expires_at, last_used_at, revoked_at FROM api_keys WHERE id = ?1")
    .bind(id)
    .first<{ tenant_id: string; secret_hash: string; scopes: string; expires_at: number | null; last_used_at: number | null; revoked_at: number | null }>();
  // Hash even when the id is unknown, so both paths do the same work.
  const hash = await sha256Hex(secret);
  if (!row || !timingSafeEqual(hash, row.secret_hash)) return invalid;
  if (row.revoked_at !== null || (row.expires_at !== null && row.expires_at <= now)) return invalid;
  const scopes = row.scopes.split(" ").filter(isScope);
  if (!scopes.includes(required)) return { ok: false, status: 403, error: "insufficient_scope" };
  if (row.last_used_at === null || now - row.last_used_at >= LAST_USED_RESOLUTION_MS) {
    await env.DB.prepare("UPDATE api_keys SET last_used_at = ?2 WHERE id = ?1").bind(id, now).run();
  }
  return { ok: true, keyId: id, tenantId: row.tenant_id, scopes };
}

/** Revokes a key. Scoped to the tenant (a key id from another tenant changes nothing) and to tenant admins. */
export async function revokeApiKey(env: Env, tenantId: string, keyId: string, actorId: string, now = Date.now()): Promise<boolean> {
  if (!(await canManageKeys(env.DB, tenantId, actorId))) return false;
  const res = await env.DB.prepare("UPDATE api_keys SET revoked_at = ?3 WHERE id = ?1 AND tenant_id = ?2 AND revoked_at IS NULL").bind(keyId, tenantId, now).run();
  if (!res.meta.changes) return false;
  await appendAudit(env, { actor: actorId, action: "api_key.revoked", target: keyId });
  return true;
}

/** What a key list may show: never the secret or its hash. */
export async function listApiKeys(db: D1Database, tenantId: string) {
  const rows = await db
    .prepare("SELECT id, name, scopes, created_at, expires_at, last_used_at, revoked_at FROM api_keys WHERE tenant_id = ?1 ORDER BY created_at DESC")
    .bind(tenantId)
    .all<{ id: string; name: string; scopes: string; created_at: number; expires_at: number | null; last_used_at: number | null; revoked_at: number | null }>();
  return rows.results.map((r) => ({ ...r, prefix: `smp_${r.id}`, scopes: r.scopes.split(" ") }));
}
