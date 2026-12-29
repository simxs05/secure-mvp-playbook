// Background jobs (docs/31): claim, lease, fencing token, tenant isolation, dead letters and the sweep.
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { consumeJobs, deadLetterJob, enqueueJob, JOB_LEASE_MS, JobHeld, MAX_ACTIVE_JOBS_PER_TENANT, MAX_CONSUMER_MS, resendStuckJobs, retryDelaySeconds, runJob, STUCK_AFTER_MS, type JobMessage } from "../src/jobs";

const db = env.DB;
const alice = { tenantId: "t1", userId: "alice" };
const queue = { sent: [] as JobMessage[], async send(m: JobMessage) { this.sent.push(m); } };
const row = (id: string) => db.prepare("SELECT status, result, claim FROM jobs WHERE id = ?1").bind(id).first<{ status: string; result: string | null; claim: string | null }>();
const add = async (key = "k1", actor = alice, now?: number) => (await enqueueJob(db, queue, actor, { kind: "report", input: { a: 1 }, idempotencyKey: key }, now))!;

beforeEach(async () => {
  queue.sent = [];
  await db.batch([db.prepare("DELETE FROM jobs"), db.prepare("DELETE FROM memberships")]);
  await db.prepare("INSERT INTO memberships (tenant_id, user_id, role, created_at) VALUES ('t1', 'alice', 'member', 0), ('t2', 'bob', 'member', 0)").run();
});

describe("enqueue", () => {
  it("a double click makes one job, and another user's same key makes their own", async () => {
    const [a, b] = await Promise.all([add(), add()]);
    expect(a).toBe(b);
    expect(await add("k1", { tenantId: "t2", userId: "bob" })).not.toBe(a);
  });

  it("refuses a user who is not a member of the tenant", async () => {
    expect(await enqueueJob(db, queue, { tenantId: "t2", userId: "alice" }, { kind: "report", input: {}, idempotencyKey: "x" })).toBeNull();
    expect(queue.sent).toEqual([]);
  });

  it("stops one tenant at its limit without touching another", async () => {
    await db.batch(Array.from({ length: MAX_ACTIVE_JOBS_PER_TENANT }, (_, i) =>
      db.prepare("INSERT INTO jobs (id, tenant_id, created_by, kind, input, idempotency_key, created_at, updated_at) VALUES (?1, 't1', 'alice', 'k', '{}', ?1, 0, 0)").bind(`f${i}`)));
    expect(await enqueueJob(db, queue, alice, { kind: "report", input: {}, idempotencyKey: "over" })).toBeNull();
    expect(await add("k", { tenantId: "t2", userId: "bob" })).toBeTruthy();
  });

  it("keeps the job when the queue is down, and the sweep sends it later", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = { send: async () => { throw new Error("queue down"); } };
    const id = (await enqueueJob(db, down, alice, { kind: "report", input: {}, idempotencyKey: "d" }, 1000))!;
    expect(await resendStuckJobs(db, queue, 1000 + STUCK_AFTER_MS)).toBe(0);
    expect(await resendStuckJobs(db, queue, 1001 + STUCK_AFTER_MS)).toBe(1);
    expect(queue.sent).toEqual([{ jobId: id }]);
  });
});

describe("running", () => {
  it("runs once, with the job id as the provider's idempotency key", async () => {
    const id = await add();
    const work = vi.fn(async (_j: unknown, o: { idempotencyKey: string }) => o.idempotencyKey);
    expect(await runJob(db, id, work)).toBe("done");
    expect(await runJob(db, id, work)).toBe("skipped");
    expect(work).toHaveBeenCalledTimes(1);
    expect(await row(id)).toMatchObject({ status: "done", result: id });
  });

  it("the lease outlives the longest consumer run, so a live worker is never overtaken", async () => {
    expect(JOB_LEASE_MS).toBeGreaterThan(MAX_CONSUMER_MS);
    const id = await add();
    const start = Date.now();
    await runJob(db, id, async () => {
      const second = vi.fn(async () => "x");
      await expect(runJob(db, id, second, start + MAX_CONSUMER_MS)).rejects.toBeInstanceOf(JobHeld);
      expect(second).not.toHaveBeenCalled();
      return "first";
    }, start);
    expect(await row(id)).toMatchObject({ status: "done", result: "first" });
  });

  it("a worker that lost its lease can't overwrite the new owner, on success or on failure", async () => {
    for (const fails of [false, true]) {
      const id = await add(`lost-${fails}`);
      const start = Date.now();
      const late = runJob(db, id, async () => {
        // The lease ends and a second worker claims the job while this one is still busy.
        await runJob(db, id, async () => "new owner", start + JOB_LEASE_MS + 1);
        if (fails) throw new Error("late failure");
        return "stale";
      }, start);
      if (fails) await expect(late).rejects.toThrow("late failure");
      else expect(await late).toBe("lost");
      expect(await row(id)).toMatchObject({ status: "done", result: "new owner" });
    }
  });

  it("a late failure doesn't free a job the new owner is still running", async () => {
    const id = await add();
    const start = Date.now();
    let inner: Promise<unknown> | undefined;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    await expect(runJob(db, id, async () => {
      await new Promise<void>((claimed) => {
        inner = runJob(db, id, async () => { claimed(); await gate; return "new owner"; }, start + JOB_LEASE_MS + 1);
      });
      throw new Error("late failure");
    }, start)).rejects.toThrow("late failure");
    expect((await row(id))?.status).toBe("running");
    release();
    await inner;
    expect(await row(id)).toMatchObject({ status: "done", result: "new owner" });
  });

  it("refuses the work when the user has left the tenant since the click", async () => {
    const id = await add();
    await db.prepare("DELETE FROM memberships WHERE user_id = 'alice'").run();
    const work = vi.fn(async () => "x");
    expect(await runJob(db, id, work)).toBe("refused");
    expect(work).not.toHaveBeenCalled();
    expect(await row(id)).toMatchObject({ status: "failed", result: "not_allowed" });
  });

  it("a failed run goes back to the queue and can run again", async () => {
    const id = await add();
    await expect(runJob(db, id, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await row(id)).toMatchObject({ status: "queued", claim: null });
    expect(await runJob(db, id, async () => "ok")).toBe("done");
  });
});

describe("consumer, retries and dead letters", () => {
  it("acknowledges a good message and retries only the bad one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const [good, bad] = [await add("g"), await add("b")];
    const msg = (jobId: string) => ({ body: { jobId }, attempts: 1, ack: vi.fn(), retry: vi.fn() });
    const m = [msg(good), msg(bad)];
    await consumeJobs({ messages: m } as unknown as MessageBatch<JobMessage>, db, async (j) => { if (j.id === bad) throw new Error("boom"); return "ok"; });
    expect([m[0]!.ack, m[1]!.ack].map((f) => f.mock.calls.length)).toEqual([1, 0]);
    expect([m[0]!.retry, m[1]!.retry].map((f) => f.mock.calls.length)).toEqual([0, 1]);
  });

  it("waits out a live lease before the next try, and never longer than the sweep threshold", () => {
    expect(retryDelaySeconds(new JobHeld(600), 1, () => 0)).toBe(600);
    expect(retryDelaySeconds(new Error("x"), 1, () => 1)).toBe(10);
    expect(retryDelaySeconds(new JobHeld(JOB_LEASE_MS / 1000), 50, () => 1) * 1000).toBeLessThan(STUCK_AFTER_MS);
  });

  it("the dead-letter step doesn't fail a job that is finished or still running", async () => {
    const [finished, running, waiting] = [await add("1"), await add("2"), await add("3")];
    await runJob(db, finished, async () => "ok");
    await runJob(db, running, async () => { expect(await deadLetterJob(db, running)).toBe(false); return "ok"; });
    expect(await deadLetterJob(db, finished)).toBe(false);
    expect(await deadLetterJob(db, waiting)).toBe(true);
    expect(await row(waiting)).toMatchObject({ status: "failed", result: "gave_up" });
  });
});
