// Outbound calls (docs/32), shared cache (docs/30), store notifications (docs/37), billing (docs/33).
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessState, accountsWithDuplicateSubscriptions, GRACE_MS, syncSubscription, type ProviderSubscription, type SubStatus } from "../src/billing";
import { freeLabel, reconcileSpend, reconcileSpendOrAlert, reserveBudget, reserveFreeBudgetOrAlert } from "../src/cost-cap";
import { callProvider, retryAfterMs, type CallOptions } from "../src/provider-call";
import { cached, CacheBusy, type CacheStore } from "../src/shared-cache";
import { appleNotification, MAX_NOTIFICATION_BYTES } from "../src/store-notification";

const db = env.DB;

describe("callProvider", () => {
  const T = Date.parse("Wed, 21 Oct 2026 07:28:00 GMT");
  const run = async (replies: (Response | Error)[], o: Partial<CallOptions> = {}) => {
    let now = T;
    const waits: number[] = [];
    const send = vi.fn(async () => { const r = replies.shift()!; if (r instanceof Error) throw r; return r; });
    const out = await callProvider("https://api.example/x", {}, { timeoutMs: 1000, deadlineMs: 60_000, tries: 3, idempotent: true, ...o },
      { fetch: send as unknown as typeof fetch, now: () => now, random: () => 0, sleep: async (ms) => { waits.push(ms); now += ms; } })
      .catch((e: Error) => e);
    return { out, waits, calls: send.mock.calls.length };
  };

  it("reads Retry-After as seconds and as an HTTP date", () => {
    expect(retryAfterMs("7", T)).toBe(7000);
    expect(retryAfterMs("Wed, 21 Oct 2026 07:28:30 GMT", T)).toBe(30_000);
    expect(retryAfterMs("Wed, 21 Oct 2026 07:27:00 GMT", T)).toBe(0);
    for (const bad of [null, "", "soon", "-5", "1.5"]) expect(retryAfterMs(bad, T)).toBe(0);
  });

  it("waits at least as long as the provider asked, in both formats", async () => {
    for (const h of ["30", "Wed, 21 Oct 2026 07:28:30 GMT"]) {
      const r = await run([new Response("", { status: 429, headers: { "retry-after": h } }), new Response("ok")]);
      expect(r.waits).toEqual([30_000]);
      expect(r.calls).toBe(2);
    }
  });

  it("gives up at once when the wait is longer than the deadline", async () => {
    const r = await run([new Response("", { status: 503, headers: { "retry-after": "3600" } })]);
    expect([r.calls, r.waits.length]).toEqual([1, 0]);
  });

  it("never retries a 429 that is a spending limit, and leaves the body readable", async () => {
    for (const error of [
      { type: "rate_limit_error", details: { error_code: "enforced_spend_limit_reached" } },
      { code: "project_spend_limit_exceeded" }, { code: "organization_spend_limit_exceeded" }, { code: "api_key_spend_limit_exceeded" },
      { type: "insufficient_quota", code: "something_new" },
    ]) {
      const r = await run([Response.json({ error }, { status: 429 }), new Response("ok")]);
      expect(r.calls).toBe(1);
      expect(await (r.out as Response).json()).toEqual({ error });
    }
  });

  it("still retries an ordinary rate limit and a body that isn't JSON", async () => {
    for (const body of ['{"error":{"type":"rate_limit_error"}}', "null", "slow down"]) {
      expect((await run([new Response(body, { status: 429 }), new Response("ok")])).calls).toBe(2);
    }
  });

  it("doesn't repeat a call that isn't idempotent, or a 4xx, or past the try limit", async () => {
    expect((await run([new Response("", { status: 500 })], { idempotent: false })).calls).toBe(1);
    expect((await run([new Response("", { status: 400 })])).calls).toBe(1);
    const r = await run([new Error("net"), new Error("net"), new Error("last")]);
    expect(r.calls).toBe(3);
    expect((r.out as Error).message).toBe("last");
  });
});

describe("shared cache", () => {
  const memory = () => {
    const data = new Map<string, unknown>();
    const locks = new Map<string, string>();
    const store: CacheStore = {
      get: async (k) => data.get(k) ?? null,
      set: async (k, v) => data.set(k, v),
      lock: async (k, t) => (locks.has(k) ? false : (locks.set(k, t), true)),
      unlock: async (k, t) => { if (locks.get(k) === t) locks.delete(k); },
    };
    return { data, locks, store };
  };
  const o = { ttlMs: 60_000, staleMs: 60_000, maxLoadMs: 2000, pollMs: 5 };
  const slow = (v: string) => vi.fn(async () => { await new Promise((r) => setTimeout(r, 60)); return v; });

  it("20 parallel misses run the slow query once", async () => {
    const { store, locks } = memory();
    const load = slow("v");
    expect(new Set(await Promise.all(Array.from({ length: 20 }, () => cached(store, "t1", "stats", o, load))))).toEqual(new Set(["v"]));
    expect(load).toHaveBeenCalledTimes(1);
    expect(locks.size).toBe(0);
  });

  it("two tenants never share an entry, even with crafted names", async () => {
    const { store, data } = memory();
    expect(await cached(store, "a:b", "c", o, async () => "one")).toBe("one");
    expect(await cached(store, "a", "b:c", o, async () => "two")).toBe("two");
    expect(data.size).toBe(2); // first layer: separate keys
    // Second layer: an entry that names another tenant is never served, even under this tenant's key.
    data.set("v1:t1:s", { tenant: "t2", value: "other tenant's data", freshUntil: Date.now() + 60_000 });
    expect(await cached(store, "t1", "s", o, async () => "mine")).toBe("mine");
    await expect(cached(store, "", "c", o, async () => "x")).rejects.toThrow("tenant");
  });

  it("serves the stale value while one request rebuilds", async () => {
    const { store, locks } = memory();
    await cached(store, "t1", "s", { ...o, ttlMs: -1 }, async () => "old");
    locks.set("v1:t1:s:lock", "someone else");
    const load = slow("new");
    expect(await cached(store, "t1", "s", o, load)).toBe("old");
    expect(load).not.toHaveBeenCalled();
  });

  it("answers busy instead of rebuilding twice, and never removes another request's lock", async () => {
    const { store, locks } = memory();
    locks.set("v1:t1:s:lock", "someone else");
    const load = slow("v");
    await expect(cached(store, "t1", "s", { ...o, maxLoadMs: 30 }, load)).rejects.toBeInstanceOf(CacheBusy);
    expect(load).not.toHaveBeenCalled();
    expect(locks.get("v1:t1:s:lock")).toBe("someone else");
  });

  it("frees the lock when the query fails, and works without the store", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, locks } = memory();
    await expect(cached(store, "t1", "s", o, async () => { throw new Error("db"); })).rejects.toThrow("db");
    expect(locks.size).toBe(0);
    const down = async () => { throw new Error("redis down"); };
    expect(await cached({ get: down, set: down, lock: down, unlock: down }, "t1", "s", o, async () => "direct")).toBe("direct");
  });
});

describe("App Store notification", () => {
  const deps = () => ({
    verifier: {
      verifyAndDecodeNotification: vi.fn(async (p: string) => { if (p !== "signed") throw new Error("bad"); return { notificationUUID: "u1", data: { signedTransactionInfo: "tx" } }; }),
      verifyAndDecodeTransaction: vi.fn(async () => ({ originalTransactionId: "o1" })),
    },
    saveOnceAndQueue: vi.fn(async () => {}),
  });
  const post = (body: BodyInit) => new Request("https://app.example/webhooks/apple", { method: "POST", body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);

  it("saves a verified notification once", async () => {
    const d = deps();
    expect((await appleNotification(post('{"signedPayload":"signed"}'), d)).status).toBe(200);
    expect(d.saveOnceAndQueue).toHaveBeenCalledWith("u1", "o1");
  });

  it("refuses an oversized body before parsing or verifying it, with or without Content-Length", async () => {
    const big = JSON.stringify({ signedPayload: "a".repeat(MAX_NOTIFICATION_BYTES) });
    for (const body of [big, new Response(big).body!]) {
      const d = deps();
      expect((await appleNotification(post(body), d)).status).toBe(413);
      expect(d.verifier.verifyAndDecodeNotification).not.toHaveBeenCalled();
    }
  });

  it("answers 400 and stores nothing for a bad signature, a wrong type or broken JSON", async () => {
    for (const body of ['{"signedPayload":"forged"}', '{"signedPayload":{"a":1}}', '{"signedPayload":""}', "null", "{"]) {
      const d = deps();
      expect((await appleNotification(post(body), d)).status).toBe(400);
      expect(d.saveOnceAndQueue).not.toHaveBeenCalled();
    }
  });

  it("lets a storage failure through, so Apple tries again", async () => {
    await expect(appleNotification(post('{"signedPayload":"signed"}'), { ...deps(), saveOnceAndQueue: async () => { throw new Error("db"); } })).rejects.toThrow("db");
  });
});

describe("billing", () => {
  const NOW = 1_800_000_000_000;
  const sub = (id: string, status: SubStatus): ProviderSubscription => ({ id, customerId: "cus_1", priceId: "p", status });
  const sync = (id: string, status: SubStatus, at = NOW) => syncSubscription(db, async () => sub(id, status), id, () => at);
  const state = (now = NOW) => accessState(db, "acc", now);

  beforeEach(async () => {
    await db.batch(["subscriptions", "billing_customers", "access_holds"].map((t) => db.prepare(`DELETE FROM ${t}`)));
    await db.prepare("INSERT INTO billing_customers VALUES ('cus_1', 'acc')").run();
  });

  it("maps every status to one answer", async () => {
    expect(await state()).toBe("none");
    const want: Record<SubStatus, string> = { active: "full", trialing: "full", past_due: "grace", unpaid: "read_only", paused: "read_only", canceled: "none", incomplete: "none", incomplete_expired: "none" };
    let at = NOW;
    for (const [status, access] of Object.entries(want)) {
      await sync("s1", status as SubStatus, ++at);
      expect([status, await state()]).toEqual([status, access]);
    }
  });

  it("a slow old fetch can't overwrite a newer answer", async () => {
    let clock = NOW;
    const slowOld = syncSubscription(db, async () => {
      expect(await sync("s1", "canceled", NOW + 5)).toBe(true); // a newer event finishes first
      clock = NOW + 10;
      return sub("s1", "active");
    }, "s1", () => clock);
    expect(await slowOld).toBe(false);
    expect(await state()).toBe("none");
  });

  it("grace ends after seven days, even when more past_due events arrive", async () => {
    await sync("s1", "past_due", NOW);
    await sync("s1", "past_due", NOW + GRACE_MS - 1);
    expect(await state(NOW + GRACE_MS - 1)).toBe("grace");
    expect(await state(NOW + GRACE_MS)).toBe("read_only");
  });

  it("an open hold blocks a paying account until it is released", async () => {
    await sync("s1", "active");
    await db.prepare("INSERT INTO access_holds VALUES ('dp_1', 'acc', 'disputed', 0, NULL), ('re_1', 'acc', 'refunded', 0, 5)").run();
    expect(await state()).toBe("blocked");
    await db.prepare("UPDATE access_holds SET released_at = 9").run();
    expect(await state()).toBe("full");
  });

  it("a double payer keeps access and shows up for a person to fix", async () => {
    await sync("s1", "active");
    expect(await accountsWithDuplicateSubscriptions(db)).toEqual([]);
    await sync("s2", "past_due");
    expect(await state()).toBe("full");
    expect(await accountsWithDuplicateSubscriptions(db)).toEqual(["acc"]);
  });
});

describe("cost cap when the estimate was too low", () => {
  it("records the real cost past the cap, alerts, and refuses the next call", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await db.batch([db.prepare("DELETE FROM spend"), db.prepare("DELETE FROM alert_state")]);
    const day = "2026-03-01";
    expect(await reserveBudget(db, 1, 0.5, "ai", day)).toBe(true);
    await reconcileSpendOrAlert(env, 1, 0.2, "ai", day);
    expect((await db.prepare("SELECT kind FROM alert_state").all()).results).toEqual([]);
    await reconcileSpendOrAlert(env, 1, 0.9, "ai", day);
    expect((await db.prepare("SELECT ROUND(SUM(usd), 2) AS t FROM spend").first<{ t: number }>())?.t).toBe(1.6);
    expect((await db.prepare("SELECT kind FROM alert_state").all()).results).toEqual([{ kind: "cost_cap" }]);
    expect(await reserveBudget(db, 1, 0.01, "ai", day)).toBe(false);
  });
});

describe("free tier budget", () => {
  const day = "2026-03-02";
  const free = (usd: number) => reserveFreeBudgetOrAlert(env, 10, 1, usd, "chat", day);
  beforeEach(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await db.batch([db.prepare("DELETE FROM spend"), db.prepare("DELETE FROM alert_state")]);
  });

  it("free accounts together stop at the free share, and paying customers keep working", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => free(0.25)));
    expect(results.filter(Boolean)).toHaveLength(4);
    expect((await db.prepare("SELECT kind FROM alert_state").all()).results).toEqual([{ kind: "cost_cap" }]);
    expect(await reserveBudget(db, 10, 5, "chat", day)).toBe(true);
  });

  it("paid spend doesn't use up the free share, but the total cap still binds free users", async () => {
    await reserveBudget(db, 10, 9.5, "chat", day);
    expect(await free(0.5)).toBe(true);
    expect(await free(0.1)).toBe(false);
  });

  it("the real cost of a free call counts against the free share", async () => {
    expect(await free(0.5)).toBe(true);
    await reconcileSpend(db, 0.5, freeLabel("chat"), day);
    expect(await free(0.01)).toBe(false);
  });
});
