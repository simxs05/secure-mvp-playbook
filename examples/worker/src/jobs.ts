/**
 * Background jobs on Cloudflare Queues + D1 (docs/31-scaling-and-load-testing.md, section 3).
 *
 * Queues deliver at least once, so the same message can reach two workers. Four rules make that safe:
 *   1. Claim   one conditional UPDATE decides who runs the job.
 *   2. Lease   longer than the longest time a consumer may run, so a live worker is never overtaken.
 *   3. Fence   every later write names this claim, so a worker that did lose its lease changes nothing.
 *   4. Provider idempotency key = job id, for the one gap a database can't close: a call that succeeded
 *      just before a crash.
 */

/** Cloudflare stops a queue consumer after 15 minutes of wall time. */
export const MAX_CONSUMER_MS = 15 * 60_000;
export const JOB_LEASE_MS = MAX_CONSUMER_MS + 60_000;
export const MAX_ACTIVE_JOBS_PER_TENANT = 100;
/** Longer than any retry delay below, so the sweep only finds jobs whose message was really lost. */
export const STUCK_AFTER_MS = 60 * 60_000;
export const JOB_RETENTION_MS = 30 * 24 * 60 * 60_000;

export interface JobMessage { jobId: string }
export interface Job { id: string; tenant_id: string; created_by: string; kind: string; input: string }
export type Work = (job: Job, opts: { idempotencyKey: string }) => Promise<string>;
type Sender = { send(message: JobMessage): Promise<unknown> };
type Actor = { tenantId: string; userId: string };

/** Another worker holds a live lease. Wait for it to end instead of using up the retries. */
export class JobHeld extends Error {
  readonly seconds: number;
  constructor(seconds: number) {
    super("held by another worker");
    this.seconds = seconds;
  }
}

/**
 * Saves the job, then queues it. `actor` comes from the verified session, never from the request body.
 * Returns the same id for the same idempotency key, and null when the tenant is at its limit or the
 * user is not a member. If send() fails, the row stays and resendStuckJobs() picks it up.
 */
export async function enqueueJob(
  db: D1Database, queue: Sender, actor: Actor,
  job: { kind: string; input: unknown; idempotencyKey: string }, now = Date.now(),
): Promise<string | null> {
  const find = () => db.prepare("SELECT id FROM jobs WHERE tenant_id = ?1 AND created_by = ?2 AND idempotency_key = ?3")
    .bind(actor.tenantId, actor.userId, job.idempotencyKey).first<{ id: string }>();
  const existing = await find();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  // One statement checks membership and the tenant's limit and inserts, so parallel requests can't pass it.
  const res = await db.prepare(
    `INSERT INTO jobs (id, tenant_id, created_by, kind, input, idempotency_key, created_at, updated_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
      WHERE EXISTS (SELECT 1 FROM memberships WHERE tenant_id = ?2 AND user_id = ?3)
        AND (SELECT COUNT(*) FROM jobs WHERE tenant_id = ?2 AND status IN ('queued', 'running')) < ?8
     ON CONFLICT (tenant_id, created_by, idempotency_key) DO NOTHING`,
  ).bind(id, actor.tenantId, actor.userId, job.kind, JSON.stringify(job.input), job.idempotencyKey, now, MAX_ACTIVE_JOBS_PER_TENANT).run();
  if (res.meta.changes !== 1) return (await find())?.id ?? null; // lost a double-click race, or refused
  await queue.send({ jobId: id }).catch((e) => console.error("job not queued yet", id, String(e)));
  return id;
}

/** Runs one delivery. Returns when the message can be acknowledged; throws when it must be retried. */
export async function runJob(db: D1Database, jobId: string, work: Work, now = Date.now()): Promise<"done" | "refused" | "lost" | "skipped"> {
  const claim = crypto.randomUUID();
  const job = await db.prepare(
    `UPDATE jobs SET status = 'running', claim = ?1, lease_until = ?2, updated_at = ?3
      WHERE id = ?4 AND (status = 'queued' OR (status = 'running' AND lease_until < ?3))
      RETURNING id, tenant_id, created_by, kind, input`,
  ).bind(claim, now + JOB_LEASE_MS, now, jobId).first<Job>();
  if (!job) {
    const row = await db.prepare("SELECT status, lease_until FROM jobs WHERE id = ?1").bind(jobId).first<{ status: string; lease_until: number }>();
    if (row?.status === "running") throw new JobHeld(Math.max(1, Math.ceil((row.lease_until - now) / 1000)));
    return "skipped"; // done, failed or deleted
  }

  // Zero rows changed means another worker owns the job now: this one must not touch it.
  const settle = async (status: "queued" | "done" | "failed", result: string | null) =>
    (await db.prepare("UPDATE jobs SET status = ?1, result = ?2, claim = NULL, lease_until = 0, updated_at = ?3 WHERE id = ?4 AND status = 'running' AND claim = ?5")
      .bind(status, result, Date.now(), job.id, claim).run()).meta.changes === 1;

  try {
    // Check again NOW: the user may have left the tenant since the click.
    const member = await db.prepare("SELECT 1 FROM memberships WHERE tenant_id = ?1 AND user_id = ?2").bind(job.tenant_id, job.created_by).first();
    if (!member) return (await settle("failed", "not_allowed")) ? "refused" : "lost";
    const result = await work(job, { idempotencyKey: job.id });
    return (await settle("done", result)) ? "done" : "lost";
  } catch (e) {
    await settle("queued", null);
    throw e;
  }
}

/** Seconds to wait before the next delivery: exponential with full jitter, after any live lease has ended. */
export function retryDelaySeconds(error: unknown, attempts: number, random = Math.random): number {
  const ceiling = Math.min(900, 10 * 2 ** (attempts - 1));
  return (error instanceof JobHeld ? error.seconds : 0) + Math.ceil(random() * ceiling);
}

/** The consumer. Point the dead-letter queue at deadLetterJobs(). */
export async function consumeJobs(batch: MessageBatch<JobMessage>, db: D1Database, work: Work): Promise<void> {
  for (const msg of batch.messages) {
    try {
      await runJob(db, msg.body.jobId, work);
      msg.ack();
    } catch (e) {
      console.error("job failed", msg.body.jobId, msg.attempts, e instanceof Error ? e.name : "error");
      msg.retry({ delaySeconds: retryDelaySeconds(e, msg.attempts) });
    }
  }
}

/** Dead-letter consumer: marks the job failed, unless it finished or a live worker still holds it. */
export async function deadLetterJob(db: D1Database, jobId: string, now = Date.now()): Promise<boolean> {
  const res = await db.prepare(
    `UPDATE jobs SET status = 'failed', result = 'gave_up', claim = NULL, lease_until = 0, updated_at = ?1
      WHERE id = ?2 AND (status = 'queued' OR (status = 'running' AND lease_until < ?1))`,
  ).bind(now, jobId).run();
  return res.meta.changes === 1;
}

/**
 * D1 and the queue can't commit together, so a crash between them leaves a job with no message.
 * Run this from a cron. Sending a message twice is harmless: the claim lets one worker win.
 */
export async function resendStuckJobs(db: D1Database, queue: Sender, now = Date.now(), limit = 100): Promise<number> {
  const { results } = await db.prepare(
    `SELECT id FROM jobs WHERE (status = 'queued' AND updated_at < ?1) OR (status = 'running' AND updated_at < ?1 AND lease_until < ?2)
      ORDER BY updated_at LIMIT ?3`,
  ).bind(now - STUCK_AFTER_MS, now, limit).all<{ id: string }>();
  for (const { id } of results) await queue.send({ jobId: id });
  return results.length;
}
