/**
 * Tamper-evident, append-only audit log (chapter 22).
 *
 * Each row stores prev_hash (the hash of the row before it) and
 *   hash = SHA-256(prev_hash + "\n" + canonical JSON of the row's fields)
 * Editing, deleting or reordering any row breaks every hash after it, and verifyAuditChain finds
 * the first broken row. It does not stop someone with database access from changing rows; it makes
 * the change detectable. To also detect deletion of the newest rows, copy the latest hash somewhere
 * the app can't write (a daily email, a separate account's storage) and compare.
 */
import { sha256Hex } from "./crypto";
import type { Env } from "./env";

export const GENESIS = "0".repeat(64);
const MAX_ATTEMPTS = 20;

export interface AuditEntry {
  actor: string;
  action: string;
  target?: string | null;
  /** Small, non-sensitive context. Serialised as JSON. Never put secrets or raw personal data here. */
  detail?: unknown;
  /** Already-hashed IP (see keyedHash in crypto.ts). Never a raw IP. */
  ipHash?: string | null;
}

interface Row {
  id: number;
  at: number;
  actor: string;
  action: string;
  target: string | null;
  detail: string | null;
  ip: string | null;
  prev_hash: string;
  hash: string;
}

/** Fixed key order and explicit nulls, so the same row always serialises to the same bytes. */
function canonical(r: Pick<Row, "at" | "actor" | "action" | "target" | "detail" | "ip">): string {
  return JSON.stringify({ at: r.at, actor: r.actor, action: r.action, target: r.target, detail: r.detail, ip: r.ip });
}

export async function rowHash(prevHash: string, r: Pick<Row, "at" | "actor" | "action" | "target" | "detail" | "ip">): Promise<string> {
  return sha256Hex(`${prevHash}\n${canonical(r)}`);
}

async function lastHash(env: Env): Promise<string> {
  const row = await env.DB.prepare("SELECT hash FROM audit_log WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1").first<{ hash: string }>();
  return row?.hash ?? GENESIS;
}

/**
 * Appends one entry to the chain.
 *
 * Concurrency: SQLite can't compute SHA-256, so the hash is computed here from the last hash we read.
 * Two requests could read the same last hash at the same time. The INSERT therefore only succeeds if,
 * at the moment it runs, the newest hash is still the one we used (a compare-and-swap in one atomic
 * statement). The loser inserts nothing, re-reads the new head and retries. The unique index on
 * prev_hash (migration 0002) is a second guard: two rows can never share a predecessor, so the chain
 * can't fork. Losers wait a short random time before retrying, so a burst of appends spreads out
 * instead of colliding again. For very high write rates, put appends behind one Durable Object
 * (a single writer) instead.
 */
export async function appendAudit(env: Env, entry: AuditEntry): Promise<string> {
  const detail = entry.detail === undefined || entry.detail === null ? null : JSON.stringify(entry.detail);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const prev = await lastHash(env);
    const row = { at: Date.now(), actor: entry.actor, action: entry.action, target: entry.target ?? null, detail, ip: entry.ipHash ?? null };
    const hash = await rowHash(prev, row);
    try {
      const res = await env.DB.prepare(
        `INSERT INTO audit_log (at, actor, action, target, detail, ip, prev_hash, hash)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
         WHERE COALESCE((SELECT hash FROM audit_log WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1), ?9) = ?7`,
      )
        .bind(row.at, row.actor, row.action, row.target, row.detail, row.ip, prev, hash, GENESIS)
        .run();
      if (res.meta.changes === 1) return hash;
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e; // lost the race on the index: retry
    }
    await new Promise((r) => setTimeout(r, Math.random() * 5 * (attempt + 1)));
  }
  throw new Error("audit log append failed after retries");
}

export type ChainResult = { ok: true; lastId: number; lastHash: string } | { ok: false; brokenAt: number };

/**
 * Walks the chain in id order. Returns the id of the first row whose link or hash doesn't match, or the
 * last verified row. `from` starts the walk after an already verified row (a checkpoint).
 */
export async function verifyAuditChain(
  env: Env,
  pageSize = 500,
  from: { afterId: number; hash: string } = { afterId: 0, hash: GENESIS },
): Promise<ChainResult> {
  let expectedPrev = from.hash;
  let afterId = from.afterId;
  for (;;) {
    const { results } = await env.DB.prepare(
      "SELECT id, at, actor, action, target, detail, ip, prev_hash, hash FROM audit_log WHERE hash IS NOT NULL AND id > ?1 ORDER BY id LIMIT ?2",
    )
      .bind(afterId, pageSize)
      .all<Row>();
    for (const r of results) {
      if (r.prev_hash !== expectedPrev) return { ok: false, brokenAt: r.id }; // a row before this one was removed or changed
      if ((await rowHash(r.prev_hash, r)) !== r.hash) return { ok: false, brokenAt: r.id }; // this row was edited
      expectedPrev = r.hash;
      afterId = r.id;
    }
    if (results.length < pageSize) return { ok: true, lastId: afterId, lastHash: expectedPrev };
  }
}

/**
 * The frequent check: verifies only rows added since the last checkpoint, so its cost doesn't grow with
 * the size of the log. It first re-reads the checkpoint row itself, so deleting or editing that row is
 * still caught; edits to older rows are caught by the full walk (`full: true`, run daily by the cron).
 * The checkpoint only moves forward after a successful walk.
 */
export async function verifyAuditChainFrom(env: Env, opts: { full?: boolean; pageSize?: number; now?: number } = {}): Promise<ChainResult> {
  const cp = opts.full
    ? null
    : await env.DB.prepare("SELECT last_id, hash FROM audit_checkpoint WHERE id = 1").first<{ last_id: number; hash: string }>();
  if (cp) {
    // The checkpoint row must still exist, carry the same hash, and its fields must still produce that hash.
    const row = await env.DB.prepare("SELECT id, at, actor, action, target, detail, ip, prev_hash, hash FROM audit_log WHERE id = ?1")
      .bind(cp.last_id)
      .first<Row>();
    if (!row || row.hash !== cp.hash || (await rowHash(row.prev_hash, row)) !== cp.hash) return { ok: false, brokenAt: cp.last_id };
  }
  const res = await verifyAuditChain(env, opts.pageSize, cp ? { afterId: cp.last_id, hash: cp.hash } : undefined);
  if (res.ok && res.lastId > 0) {
    await env.DB.prepare(
      `INSERT INTO audit_checkpoint (id, last_id, hash, at) VALUES (1, ?1, ?2, ?3)
       ON CONFLICT (id) DO UPDATE SET last_id = excluded.last_id, hash = excluded.hash, at = excluded.at`,
    )
      .bind(res.lastId, res.lastHash, opts.now ?? Date.now())
      .run();
  }
  return res;
}
