/**
 * Retention job (chapter 10: "implement deletion as a scheduled job, not a promise").
 *
 * Runs once a day from the cron in wrangler.toml and deletes rows whose purpose has ended:
 *   sessions      idle past IDLE_MS or older than ABSOLUTE_MS (they can no longer be used anyway)
 *   magic_links   expired (single-use links live 10 minutes)
 *   subscribers   still 'pending' 5 days after their confirmation link expired
 *                 (7 days after the last sign-up request; suppressed and active rows are never touched)
 *   invites       never accepted, and expired or revoked more than INVITE_GRACE_MS ago
 *                 (accepted invites stay: they record who added whom to a tenant)
 *   rate_limits   windows older than RATE_LIMIT_MAX_AGE_S (keys contain IPs and email hashes)
 *   csp_reports   older than CSP_REPORT_MAX_AGE_MS (the daily cap bounds a day, this bounds the table)
 *   webhook_events  ids older than WEBHOOK_EVENT_MAX_AGE_MS: far past any provider's retry schedule, and a
 *                 replayed delivery that old already fails the signature timestamp check
 *   used_approvals  single-use AI approval ids whose token has expired (a replay then fails on expiry)
 *   jobs          finished or failed more than JOB_RETENTION_MS ago (input and result can hold personal data)
 *
 * Every run appends one entry to the hash-chained audit log with the number of rows deleted per table
 * (counts only, never what was deleted). That entry is the proof that retention ran: see
 * examples/worker/README.md, "Proof that retention ran". The audit log itself is not pruned here:
 * deleting its oldest rows would break the hash chain (see docs/22-advanced-techniques.md).
 */
import { appendAudit } from "./audit-log";
import type { Env } from "./env";
import { JOB_RETENTION_MS } from "./jobs";
import { purgeRateLimits } from "./rate-limit";
import { ABSOLUTE_MS, IDLE_MS } from "./session";

export const RETENTION_CRON = "17 3 * * *";
export const RETENTION_ACTOR = "system:retention";
export const RETENTION_ACTION = "retention.run";
const DAY_MS = 24 * 60 * 60 * 1000;
export const PENDING_GRACE_MS = 5 * DAY_MS;
export const INVITE_GRACE_MS = 30 * DAY_MS;
/** Longer than the largest rate-limit window in use (one day), so no live window is ever deleted. */
export const RATE_LIMIT_MAX_AGE_S = 2 * 24 * 60 * 60;
export const CSP_REPORT_MAX_AGE_MS = 30 * DAY_MS;
export const WEBHOOK_EVENT_MAX_AGE_MS = 30 * DAY_MS;

export interface RetentionResult {
  sessions: number;
  magic_links: number;
  subscribers: number;
  invites: number;
  rate_limits: number;
  csp_reports: number;
  webhook_events: number;
  used_approvals: number;
  jobs: number;
}

export async function runRetention(env: Env, now = Date.now()): Promise<{ deleted: RetentionResult; auditHash: string }> {
  const changes = async (sql: string, ...args: unknown[]) => (await env.DB.prepare(sql).bind(...args).run()).meta.changes ?? 0;
  const deleted: RetentionResult = {
    sessions: await changes("DELETE FROM sessions WHERE last_seen_at < ?1 OR created_at < ?2", now - IDLE_MS, now - ABSOLUTE_MS),
    magic_links: await changes("DELETE FROM magic_links WHERE expires_at < ?1", now),
    subscribers: await changes(
      "DELETE FROM subscribers WHERE status = 'pending' AND confirmed_at IS NULL AND token_expires IS NOT NULL AND token_expires < ?1",
      now - PENDING_GRACE_MS,
    ),
    invites: await changes(
      "DELETE FROM invites WHERE accepted_at IS NULL AND (expires_at < ?1 OR (revoked_at IS NOT NULL AND revoked_at < ?1))",
      now - INVITE_GRACE_MS,
    ),
    rate_limits: await purgeRateLimits(env.DB, RATE_LIMIT_MAX_AGE_S, Math.floor(now / 1000)),
    csp_reports: await changes("DELETE FROM csp_reports WHERE at < ?1", now - CSP_REPORT_MAX_AGE_MS),
    webhook_events: await changes("DELETE FROM webhook_events WHERE received_at < ?1", now - WEBHOOK_EVENT_MAX_AGE_MS),
    used_approvals: await changes("DELETE FROM used_approvals WHERE expires_at < ?1", now),
    jobs: await changes("DELETE FROM jobs WHERE status IN ('done', 'failed') AND updated_at < ?1", now - JOB_RETENTION_MS),
  };
  // The proof: one tamper-evident entry per run, counts only.
  const auditHash = await appendAudit(env, { actor: RETENTION_ACTOR, action: RETENTION_ACTION, detail: { deleted } });
  return { deleted, auditHash };
}
