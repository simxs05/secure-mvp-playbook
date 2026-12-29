import { createScheduledController, env } from "cloudflare:test";
import { JOB_RETENTION_MS } from "../src/jobs";
import { beforeEach, describe, expect, it } from "vitest";
import { verifyAuditChain } from "../src/audit-log";
import worker from "../src/index";
import { purgeRateLimits, rateLimit } from "../src/rate-limit";
import { CSP_REPORT_MAX_AGE_MS, INVITE_GRACE_MS, PENDING_GRACE_MS, WEBHOOK_EVENT_MAX_AGE_MS, RETENTION_ACTION, RETENTION_ACTOR, RETENTION_CRON, runRetention } from "../src/retention";
import { ABSOLUTE_MS, IDLE_MS } from "../src/session";

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  for (const t of ["sessions", "magic_links", "subscribers", "invites", "rate_limits", "audit_log", "audit_checkpoint", "csp_reports", "webhook_events", "used_approvals", "jobs"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
});

const run = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).run();
const col = async (sql: string) => (await env.DB.prepare(sql).all<Record<string, unknown>>()).results.map((r) => Object.values(r)[0]);

/** The documented "proof that retention ran" query (examples/worker/README.md). */
const PROOF_SQL = `SELECT at, detail, hash FROM audit_log WHERE action = 'retention.run' ORDER BY id DESC LIMIT 1`;

async function seed() {
  const session = (id: string, created: number, seen: number) =>
    run("INSERT INTO sessions (id_hash, user_id, csrf_token, created_at, last_seen_at) VALUES (?1, 'adm_1', 'c', ?2, ?3)", id, created, seen);
  await session("fresh", NOW - 60_000, NOW - 60_000);
  await session("idle", NOW - IDLE_MS - 120_000, NOW - IDLE_MS - 1);
  await session("too-old", NOW - ABSOLUTE_MS - 1, NOW - 1000);

  await run("INSERT INTO magic_links (token_hash, admin_id, expires_at, used_at) VALUES ('live', 'adm_1', ?1, NULL)", NOW + 60_000);
  await run("INSERT INTO magic_links (token_hash, admin_id, expires_at, used_at) VALUES ('expired', 'adm_1', ?1, NULL)", NOW - 1);
  await run("INSERT INTO magic_links (token_hash, admin_id, expires_at, used_at) VALUES ('used', 'adm_1', ?1, ?2)", NOW - 1, NOW - 300_000);

  const sub = (email: string, status: string, tokenExpires: number | null, confirmedAt: number | null) =>
    run("INSERT INTO subscribers (email, status, token_hash, token_expires, created_at, confirmed_at) VALUES (?1, ?2, NULL, ?3, ?4, ?5)", email, status, tokenExpires, NOW - 30 * DAY, confirmedAt);
  await sub("stale-pending@example.com", "pending", NOW - PENDING_GRACE_MS - 1, null);
  await sub("recent-pending@example.com", "pending", NOW - DAY, null);
  await sub("active@example.com", "active", null, NOW - 20 * DAY);
  await sub("unsubscribed@example.com", "unsubscribed", null, NOW - 20 * DAY);
  await sub("bounced@example.com", "bounced", NOW - 60 * DAY, null);

  const invite = (id: string, expires: number, accepted: number | null, revoked: number | null) =>
    run(
      `INSERT INTO invites (id, token_hash, tenant_id, email, role, invited_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
       VALUES (?1, ?1, 't1', ?1 || '@example.com', 'member', 'u_owner', ?2, ?3, ?4, ?5, ?6)`,
      id, expires - 7 * DAY, expires, accepted, accepted ? "u_new" : null, revoked,
    );
  await invite("inv-open", NOW + DAY, null, null);
  await invite("inv-expired-recently", NOW - DAY, null, null);
  await invite("inv-expired-long-ago", NOW - INVITE_GRACE_MS - 1, null, null);
  await invite("inv-revoked-long-ago", NOW + DAY, null, NOW - INVITE_GRACE_MS - 1);
  await invite("inv-accepted-long-ago", NOW - 90 * DAY, NOW - 95 * DAY, null);

  const nowS = Math.floor(NOW / 1000);
  await rateLimit(env.DB, "sub:ip:1.1.1.1", 5, 600, nowS); // live
  await rateLimit(env.DB, "honey:all", 500, 86_400, nowS); // live one-day window: must survive
  await rateLimit(env.DB, "sub:ip:2.2.2.2", 5, 600, nowS - 3 * 86_400); // old
  await rateLimit(env.DB, "magic:email:abc", 3, 3600, nowS - 3 * 86_400); // old

  const csp = (at: number) => run("INSERT INTO csp_reports (day, at, directive, blocked, path, disposition) VALUES ('d', ?1, 'script-src', 'inline', '/', 'enforce')", at);
  await csp(NOW - DAY); // recent: kept
  await csp(NOW - CSP_REPORT_MAX_AGE_MS - 1); // old
  await run("INSERT INTO webhook_events (id, received_at) VALUES ('evt_recent', ?1), ('evt_old', ?2)", NOW - DAY, NOW - WEBHOOK_EVENT_MAX_AGE_MS - 1);
  await run("INSERT INTO used_approvals (jti, expires_at) VALUES ('live', ?1), ('expired', ?2)", NOW + 60_000, NOW - 1);
  await run(
    `INSERT INTO jobs (id, tenant_id, created_by, kind, input, idempotency_key, status, created_at, updated_at) VALUES
      ('old-done', 't', 'u', 'k', '{}', '1', 'done', 0, ?1), ('new-done', 't', 'u', 'k', '{}', '2', 'done', 0, ?2), ('old-queued', 't', 'u', 'k', '{}', '3', 'queued', 0, ?1)`,
    NOW - JOB_RETENTION_MS - 1, NOW - JOB_RETENTION_MS + 1000,
  );
}

describe("retention job", () => {
  it("deletes only rows whose purpose has ended, and keeps the rest", async () => {
    await seed();
    const { deleted } = await runRetention(env, NOW);
    expect(deleted).toEqual({ sessions: 2, magic_links: 2, subscribers: 1, invites: 2, rate_limits: 2, csp_reports: 1, webhook_events: 1, used_approvals: 1, jobs: 1 });
    expect(await col("SELECT id_hash FROM sessions")).toEqual(["fresh"]);
    expect(await col("SELECT token_hash FROM magic_links")).toEqual(["live"]);
    expect((await col("SELECT email FROM subscribers ORDER BY email")).sort()).toEqual([
      "active@example.com", "bounced@example.com", "recent-pending@example.com", "unsubscribed@example.com",
    ]); // suppression records are never deleted
    expect((await col("SELECT id FROM invites")).sort()).toEqual(["inv-accepted-long-ago", "inv-expired-recently", "inv-open"]);
    expect((await col("SELECT key FROM rate_limits")).sort()).toEqual(["honey:all", "sub:ip:1.1.1.1"]);
    // Tables that only ever grew: CSP reports, webhook ids and used approval ids are bounded by age now.
    expect(await col("SELECT COUNT(*) FROM csp_reports")).toEqual([1]);
    expect(await col("SELECT id FROM webhook_events")).toEqual(["evt_recent"]);
    expect(await col("SELECT jti FROM used_approvals")).toEqual(["live"]);
    expect(await col("SELECT id FROM jobs ORDER BY id")).toEqual(["new-done", "old-queued"]);
  });

  it("writes one hash-chained audit entry per run with the counts, and nothing personal", async () => {
    await seed();
    await runRetention(env, NOW);
    const second = await runRetention(env, NOW); // nothing left to delete: still recorded
    expect(second.deleted).toEqual({ sessions: 0, magic_links: 0, subscribers: 0, invites: 0, rate_limits: 0, csp_reports: 0, webhook_events: 0, used_approvals: 0, jobs: 0 });

    const { results } = await env.DB.prepare("SELECT actor, action, detail, ip, hash FROM audit_log ORDER BY id").all<Record<string, string | null>>();
    expect(results.map((r) => [r.actor, r.action])).toEqual([[RETENTION_ACTOR, RETENTION_ACTION], [RETENTION_ACTOR, RETENTION_ACTION]]);
    expect(JSON.parse(results[0].detail ?? "")).toEqual({ deleted: { sessions: 2, magic_links: 2, subscribers: 1, invites: 2, rate_limits: 2, csp_reports: 1, webhook_events: 1, used_approvals: 1, jobs: 1 } });
    expect(results[1].hash).toBe(second.auditHash);
    expect(JSON.stringify(results)).not.toMatch(/@example\.com|1\.1\.1\.1|2\.2\.2\.2/);
    expect(await verifyAuditChain(env)).toMatchObject({ ok: true });

    // The documented proof query returns the latest run.
    const proof = await env.DB.prepare(PROOF_SQL).first<{ detail: string; hash: string }>();
    expect(proof?.hash).toBe(second.auditHash);
    expect(JSON.parse(proof?.detail ?? "").deleted.sessions).toBe(0);
  });

  it("runs from the daily cron only; the 30-minute cron just checks the chain", async () => {
    await seed();
    const fire = async (cron: string) => {
      await worker.scheduled(createScheduledController({ cron, scheduledTime: NOW }), env);
    };
    await fire("*/30 * * * *");
    expect(await col("SELECT action FROM audit_log")).toEqual([]);
    expect(await col("SELECT COUNT(*) FROM sessions")).toEqual([3]);

    await fire(RETENTION_CRON);
    expect(await col("SELECT action FROM audit_log")).toEqual([RETENTION_ACTION]);
  });
});

describe("rate-limit purge", () => {
  it("purges by window start time across window sizes and never resets a live window", async () => {
    const nowS = Math.floor(NOW / 1000);
    for (let i = 0; i < 3; i++) await rateLimit(env.DB, "day", 3, 86_400, nowS);
    await rateLimit(env.DB, "old", 3, 600, nowS - 5 * 86_400);
    expect(await purgeRateLimits(env.DB, 2 * 86_400, nowS)).toBe(1);
    expect((await rateLimit(env.DB, "day", 3, 86_400, nowS)).allowed).toBe(false); // the count survived the purge
  });
});
