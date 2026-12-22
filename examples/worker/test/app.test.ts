import { env, SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/crypto";
import { readSession, ABSOLUTE_MS, IDLE_MS } from "../src/session";
import { emailBucket, ipBucket, rateLimit } from "../src/rate-limit";
import { reserveBudget } from "../src/cost-cap";
import worker from "../src/index";
import * as entry from "../src/index";

const ORIGIN = "http://localhost:8787";
const call = (path: string, init: RequestInit = {}) => SELF.fetch(new Request(ORIGIN + path, init));
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

async function lastMailTo(to: string) {
  return env.DB.prepare("SELECT body FROM outbox WHERE to_addr = ?1 ORDER BY id DESC LIMIT 1").bind(to).first<{ body: string }>();
}
const tokenFrom = (link: string) => new URL(link).searchParams.get("token") ?? "";
const postForm = (path: string, data: Record<string, string>) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data).toString() });

beforeEach(async () => {
  for (const t of ["subscribers", "outbox", "rate_limits", "sessions", "magic_links", "admins", "audit_log", "audit_checkpoint", "webhook_events", "spend", "error_counts", "alert_state"])
    await env.DB.prepare(`DELETE FROM ${t}`).run();
});

describe("signup with double opt-in", () => {
  it("creates a pending subscriber, emails a link, and confirms once", async () => {
    const res = await post("/api/subscribe", { email: "Ana@Example.com", turnstile: "mock-pass" }, { "CF-Connecting-IP": "1.1.1.1" });
    expect(res.status).toBe(202);
    const sub = await env.DB.prepare("SELECT status, token_hash FROM subscribers WHERE email = 'ana@example.com'").first<{ status: string; token_hash: string }>();
    expect(sub?.status).toBe("pending");

    const token = tokenFrom((await lastMailTo("ana@example.com"))!.body);
    expect(sub?.token_hash).toBe(await sha256Hex(token)); // only the hash is stored
    expect(sub?.token_hash).not.toBe(token);

    // A link scanner's GET must not confirm anything.
    const page = await call(`/api/confirm?token=${token}`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('method="post"');
    expect(await env.DB.prepare("SELECT status FROM subscribers WHERE email = 'ana@example.com'").first("status")).toBe("pending");

    expect((await postForm("/api/confirm", { token })).status).toBe(200);
    expect((await postForm("/api/confirm", { token })).status).toBe(400); // single use
  });

  it("rejects expired confirmation tokens", async () => {
    await post("/api/subscribe", { email: "old@example.com", turnstile: "mock-pass" });
    const token = tokenFrom((await lastMailTo("old@example.com"))!.body);
    await env.DB.prepare("UPDATE subscribers SET token_expires = 1 WHERE email = 'old@example.com'").run();
    expect((await postForm("/api/confirm", { token })).status).toBe(400);
  });

  it("silently drops honeypot submissions", async () => {
    const res = await post("/api/subscribe", { email: "bot@example.com", website: "http://spam", turnstile: "mock-pass" });
    expect(res.status).toBe(202);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers").first("n")).toBe(0);
  });

  it("requires the bot check", async () => {
    expect((await post("/api/subscribe", { email: "x@example.com", turnstile: "wrong" })).status).toBe(403);
  });

  it("rate limits per IP", async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await post("/api/subscribe", { email: `u${i}@example.com`, turnstile: "mock-pass" }, { "CF-Connecting-IP": "9.9.9.9" })).status);
    expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it("gives the same answer for new and existing emails (no enumeration)", async () => {
    await post("/api/subscribe", { email: "same@example.com", turnstile: "mock-pass" });
    const t = tokenFrom((await lastMailTo("same@example.com"))!.body);
    await postForm("/api/confirm", { token: t });
    const again = await post("/api/subscribe", { email: "same@example.com", turnstile: "mock-pass" });
    expect(again.status).toBe(202);
    expect(await again.json()).toEqual({ ok: true });
  });

  it("sends security headers on every response", async () => {
    const res = await call("/nope");
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    const hsts = res.headers.get("Strict-Transport-Security") ?? "";
    expect(Number(hsts.match(/^max-age=(\d+)/)?.[1] ?? 0)).toBeGreaterThanOrEqual(31_536_000); // ASVS 5.0 3.4.1: at least one year
    expect(hsts).toContain("includeSubDomains");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  });

  it("refuses to run in mock mode unless mock mode is explicitly allowed", async () => {
    const res = await worker.fetch(new Request(ORIGIN + "/healthz"), { ...env, MODE: "mock", ALLOW_MOCK: undefined });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "misconfigured" });
  });

  it("rejects line breaks in email addresses (no header injection into outgoing mail)", async () => {
    for (const email of ["a@example.com\r\nBcc: victim@example.com", "a@example.com\nSubject: hi"])
      expect((await post("/api/subscribe", { email, turnstile: "mock-pass" }, { "CF-Connecting-IP": crypto.randomUUID() })).status).toBe(400);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM outbox").first("n")).toBe(0);
  });

  it("refuses link tokens that could carry markup into the interstitial page", async () => {
    for (const bad of ['"><script>alert(1)</script>' + "a".repeat(20), "a".repeat(19), "a".repeat(30) + "<b>"]) {
      const res = await call(`/api/confirm?token=${encodeURIComponent(bad)}`);
      expect(res.status).toBe(400);
      expect(await res.text()).not.toContain("<script>");
    }
  });
});

describe("suppression and scanners", () => {
  it("never re-mails an address that complained", async () => {
    await env.DB.prepare("INSERT INTO subscribers (email, status, created_at) VALUES ('angry@example.com', 'complained', 0)").run();
    const res = await post("/api/subscribe", { email: "angry@example.com", turnstile: "mock-pass" });
    expect(res.status).toBe(202); // same answer as always
    expect(await lastMailTo("angry@example.com")).toBeNull();
    expect(await env.DB.prepare("SELECT status FROM subscribers WHERE email = 'angry@example.com'").first("status")).toBe("complained");
  });

  it("stores no raw email in rate-limit keys", async () => {
    await post("/api/subscribe", { email: "private@example.com", turnstile: "mock-pass" });
    const keys = await env.DB.prepare("SELECT key FROM rate_limits").all<{ key: string }>();
    expect(keys.results.some((r) => r.key.includes("private@example.com"))).toBe(false);
  });

  it("rejects oversized bodies before parsing", async () => {
    const res = await post("/api/subscribe", { email: "x@example.com", turnstile: "mock-pass", pad: "a".repeat(5000) });
    expect(res.status).toBe(413);
  });
});

/** A body of `totalBytes` with no Content-Length (chunked), counting how much the Worker pulled. */
function countingStream(totalBytes: number, chunk = 64 * 1024) {
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (pulled >= totalBytes) return c.close();
      const n = Math.min(chunk, totalBytes - pulled);
      pulled += n;
      c.enqueue(new Uint8Array(n).fill(0x61));
    },
  });
  return { stream, pulled: () => pulled };
}

describe("hostile bodies and keys", () => {
  it("stops reading a chunked body without Content-Length past the cap on every unauthenticated endpoint", async () => {
    for (const path of ["/api/subscribe", "/api/confirm", "/api/admin/magic-link", "/api/admin/verify", "/api/webhooks/email"]) {
      const { stream, pulled } = countingStream(20 * 1024 * 1024);
      const req = new Request(ORIGIN + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: stream, duplex: "half" } as RequestInit);
      const res = await worker.fetch(req, env);
      expect([path, res.status]).toEqual([path, 413]);
      expect(pulled()).toBeLessThan(1024 * 1024); // the cap is 4 KB (256 KB for the webhook), never the 20 MB
    }
  });

  it("answers 400, not 500, when a JSON field is an object instead of a string", async () => {
    for (const [path, body] of [
      ["/api/subscribe", { email: { toString: 1 }, turnstile: "mock-pass" }],
      ["/api/subscribe", { email: "a@example.com", turnstile: { toString: 1 } }],
      ["/api/admin/magic-link", { email: { toString: 1 }, turnstile: "mock-pass" }],
      ["/api/confirm", { token: { toString: 1 } }],
      ["/api/admin/verify", { token: ["x"] }],
    ] as const) {
      const res = await post(path, body, { "CF-Connecting-IP": "9.9.9.9" });
      expect([path, res.status]).toEqual([path, 400]);
    }
    // Nothing reached the error-spike counter: an unauthenticated client can't trigger the alert this way.
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM error_counts").first("n")).toBe(0);
  });

  it("keys the per-IP limit on the IPv6 /64, so rotating addresses inside it doesn't help", async () => {
    expect(ipBucket("2001:db8:1:1::1")).toBe(ipBucket("2001:db8:1:1:ffff:ffff:ffff:ffff"));
    expect(ipBucket("2001:db8:1:1::1")).not.toBe(ipBucket("2001:db8:1:2::1"));
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    const statuses = [];
    for (let i = 1; i <= 6; i++) {
      const res = await post("/api/subscribe", { email: `v6-${i}@example.com`, turnstile: "mock-pass" }, { "CF-Connecting-IP": `2001:db8:1:1::${i.toString(16)}` });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it("keys the per-email limit on the inbox, so +tags don't multiply the mails one person gets", async () => {
    expect(emailBucket("Victim+1@Example.com")).toBe(emailBucket("victim+2@example.com"));
    expect(emailBucket("v.i.ctim+x@gmail.com")).toBe(emailBucket("victim@googlemail.com"));
    expect(emailBucket("a@example.com")).not.toBe(emailBucket("b@example.com"));
    for (let i = 1; i <= 6; i++) {
      await post("/api/subscribe", { email: `victim+${i}@example.com`, turnstile: "mock-pass" }, { "CF-Connecting-IP": `198.51.100.${i}` });
    }
    const mailed = await env.DB.prepare("SELECT COUNT(*) AS n FROM outbox WHERE to_addr LIKE 'victim+%@example.com'").first("n");
    expect(mailed).toBe(3); // the per-email limit, however the address is tagged
  });

  it("never flips a suppressed address back to pending when a complaint lands between check and write", async () => {
    await post("/api/subscribe", { email: "race@example.com", turnstile: "mock-pass" });
    await env.DB.prepare("DELETE FROM outbox").run();
    // A D1 wrapper that applies the complaint webhook's update right before the subscribe write runs.
    const db = env.DB;
    const racing = new Proxy(db, {
      get(target, prop) {
        if (prop !== "prepare") return Reflect.get(target, prop);
        return (sql: string) => {
          const stmt = target.prepare(sql);
          if (!sql.includes("INSERT INTO subscribers")) return stmt;
          return {
            bind: (...args: unknown[]) => {
              const bound = stmt.bind(...args);
              return {
                run: async () => {
                  await target.prepare("UPDATE subscribers SET status = 'complained' WHERE email = 'race@example.com'").run();
                  return bound.run();
                },
              };
            },
          };
        };
      },
    });
    const res = await worker.fetch(
      new Request(ORIGIN + "/api/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "race@example.com", turnstile: "mock-pass" }) }),
      { ...env, DB: racing },
    );
    expect(res.status).toBe(202);
    expect(await env.DB.prepare("SELECT status FROM subscribers WHERE email = 'race@example.com'").first("status")).toBe("complained");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM outbox").first("n")).toBe(0);
  });

  it("the Worker entry exports only handlers, or workerd refuses to start", () => {
    // A named export such as `export const LIMIT = 1` makes a real deploy crash at startup ("Incorrect type
    // for map entry"), which unit tests importing the module directly never notice.
    expect(Object.keys(entry).filter((k) => k !== "default")).toEqual([]);
  });

  it("fails closed in live mode without an https APP_ORIGIN, so a bare deploy never runs half-configured", async () => {
    for (const APP_ORIGIN of [undefined, "", "http://localhost:8787"]) {
      const res = await worker.fetch(new Request(ORIGIN + "/healthz"), { ...env, MODE: "live", APP_ORIGIN } as never);
      expect(res.status).toBe(503);
    }
    const ok = await worker.fetch(new Request(ORIGIN + "/healthz"), { ...env, MODE: "live", ALLOW_MOCK: undefined, APP_ORIGIN: "https://app.example.com" });
    expect(ok.status).toBe(200);
  });
});

describe("admin: magic link, session, CSRF, audit log", () => {
  async function signIn() {
    await env.DB.prepare("INSERT OR IGNORE INTO admins (id, email) VALUES ('adm_1', 'owner@example.com')").run();
    await post("/api/admin/magic-link", { email: "owner@example.com", turnstile: "mock-pass" }, { "CF-Connecting-IP": crypto.randomUUID() });
    const token = tokenFrom((await lastMailTo("owner@example.com"))!.body);
    const res = await postForm("/api/admin/verify", { token });
    const cookie = res.headers.get("Set-Cookie")!.split(";")[0];
    const { csrf } = (await res.json()) as { csrf: string };
    return { token, cookie, csrf };
  }

  it("answers the same for unknown emails and sends nothing", async () => {
    const res = await post("/api/admin/magic-link", { email: "nobody@example.com", turnstile: "mock-pass" });
    expect(res.status).toBe(202);
    expect(await lastMailTo("nobody@example.com")).toBeNull();
  });

  it("uses each magic link once and sets a hardened cookie", async () => {
    const { token, cookie } = await signIn();
    expect(cookie.startsWith("__Host-sid=")).toBe(true);
    expect((await postForm("/api/admin/verify", { token })).status).toBe(400);
  });

  it("expires sign-in links after at most 10 minutes", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO admins (id, email) VALUES ('adm_1', 'owner@example.com')").run();
    const before = Date.now();
    await post("/api/admin/magic-link", { email: "owner@example.com", turnstile: "mock-pass" }, { "CF-Connecting-IP": crypto.randomUUID() });
    const token = tokenFrom((await lastMailTo("owner@example.com"))!.body);
    const row = await env.DB.prepare("SELECT expires_at FROM magic_links WHERE token_hash = ?1").bind(await sha256Hex(token)).first<{ expires_at: number }>();
    expect(row!.expires_at - before).toBeLessThanOrEqual(10 * 60 * 1000 + 1000);
    await env.DB.prepare("UPDATE magic_links SET expires_at = ?1").bind(Date.now() - 1).run();
    expect((await postForm("/api/admin/verify", { token })).status).toBe(400);
  });

  it("requires a session and a valid CSRF token for state-changing actions", async () => {
    const { cookie, csrf } = await signIn();
    const base = { Cookie: cookie, "Sec-Fetch-Site": "same-origin" };
    expect((await post("/api/admin/export", {})).status).toBe(401);
    expect((await post("/api/admin/export", {}, base)).status).toBe(403);
    expect((await post("/api/admin/export", {}, { ...base, "Sec-Fetch-Site": "cross-site", "X-CSRF-Token": csrf })).status).toBe(403);
    expect((await post("/api/admin/export", {}, { ...base, "X-CSRF-Token": csrf })).status).toBe(200);
    const actions = await env.DB.prepare("SELECT action FROM audit_log ORDER BY id").all<{ action: string }>();
    expect(actions.results.map((r) => r.action)).toEqual(["login", "export_subscribers"]);
  });

  it("lets a reloaded app fetch its CSRF token again", async () => {
    const { cookie, csrf } = await signIn();
    const res = await call("/api/admin/session", { headers: { Cookie: cookie } });
    expect(await res.json()).toEqual({ ok: true, csrf });
  });

  it("limits sign-in emails per address across many IPs", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO admins (id, email) VALUES ('adm_2', 'boss@example.com')").run();
    const statuses = [];
    for (let i = 0; i < 4; i++)
      statuses.push((await post("/api/admin/magic-link", { email: "boss@example.com", turnstile: "mock-pass" }, { "CF-Connecting-IP": `10.0.0.${i}` })).status);
    expect(statuses).toEqual([202, 202, 202, 429]);
  });

  it("signs out everywhere", async () => {
    const { cookie, csrf } = await signIn();
    const h = { Cookie: cookie, "Sec-Fetch-Site": "same-origin", "X-CSRF-Token": csrf };
    expect((await post("/api/admin/logout-all", {}, h)).status).toBe(200);
    expect((await post("/api/admin/export", {}, h)).status).toBe(401);
  });

  it("stores only the SHA-256 hash of the session ID, never the ID itself", async () => {
    const { cookie } = await signIn();
    const id = cookie.slice(cookie.indexOf("=") + 1);
    const rows = await env.DB.prepare("SELECT id_hash FROM sessions").all<{ id_hash: string }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0].id_hash).toBe(await sha256Hex(id));
    expect(rows.results[0].id_hash).not.toBe(id);
  });

  it("revokes older unused sign-in links when a new one is issued", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO admins (id, email) VALUES ('adm_1', 'owner@example.com'), ('adm_3', 'other@example.com')").run();
    const ask = (email: string) => post("/api/admin/magic-link", { email, turnstile: "mock-pass" }, { "CF-Connecting-IP": crypto.randomUUID() });
    await ask("other@example.com");
    const otherAdmins = tokenFrom((await lastMailTo("other@example.com"))!.body);
    await ask("owner@example.com");
    const first = tokenFrom((await lastMailTo("owner@example.com"))!.body);
    await ask("owner@example.com");
    const second = tokenFrom((await lastMailTo("owner@example.com"))!.body);
    expect(first).not.toBe(second);
    expect((await postForm("/api/admin/verify", { token: first })).status).toBe(400); // the earlier request's link is dead
    expect((await postForm("/api/admin/verify", { token: second })).status).toBe(200);
    expect((await postForm("/api/admin/verify", { token: otherAdmins })).status).toBe(200); // other admins are unaffected
  });

  it("signs out this session only, and tells the browser to clear site data", async () => {
    const a = await signIn();
    const b = await signIn();
    const res = await post("/api/admin/logout", {}, { Cookie: a.cookie, "Sec-Fetch-Site": "same-origin", "X-CSRF-Token": a.csrf });
    expect(res.status).toBe(200);
    const csd = res.headers.get("Clear-Site-Data") ?? "";
    for (const part of ['"cache"', '"cookies"', '"storage"']) expect(csd).toContain(part);
    expect(res.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect((await call("/api/admin/session", { headers: { Cookie: a.cookie } })).status).toBe(401);
    expect((await call("/api/admin/session", { headers: { Cookie: b.cookie } })).status).toBe(200); // other sessions survive
    expect((await post("/api/admin/logout", {}, { Cookie: b.cookie, "Sec-Fetch-Site": "cross-site", "X-CSRF-Token": b.csrf })).status).toBe(403);
  });

  it("sends Clear-Site-Data when signing out everywhere", async () => {
    const { cookie, csrf } = await signIn();
    const res = await post("/api/admin/logout-all", {}, { Cookie: cookie, "Sec-Fetch-Site": "same-origin", "X-CSRF-Token": csrf });
    expect(res.headers.get("Clear-Site-Data")).toBe('"cache", "cookies", "storage"');
  });

  it("ends a session at the absolute limit even while it is used within the idle limit", async () => {
    const { cookie } = await signIn();
    const req = () => new Request(ORIGIN, { headers: { Cookie: cookie } });
    const start = (await env.DB.prepare("SELECT created_at FROM sessions").first<{ created_at: number }>())!.created_at;
    let t = start;
    while (t + IDLE_MS - 1 <= start + ABSOLUTE_MS) {
      t += IDLE_MS - 1; // never idle long enough to expire
      expect(await readSession(env.DB, req(), t)).not.toBeNull();
    }
    expect(await readSession(env.DB, req(), start + ABSOLUTE_MS + 1)).toBeNull(); // still active, but too old
  });

  it("shows only a page for GET /api/admin/verify: a link scanner's GET does not sign in or use the link", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO admins (id, email) VALUES ('adm_1', 'owner@example.com')").run();
    await post("/api/admin/magic-link", { email: "owner@example.com", turnstile: "mock-pass" }, { "CF-Connecting-IP": crypto.randomUUID() });
    const token = tokenFrom((await lastMailTo("owner@example.com"))!.body);
    const page = await call(`/api/admin/verify?token=${token}`);
    expect(page.status).toBe(200);
    expect(page.headers.get("Set-Cookie")).toBeNull();
    expect(await page.text()).toContain('method="post"');
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions").first("n")).toBe(0);
    expect(await env.DB.prepare("SELECT used_at FROM magic_links WHERE token_hash = ?1").bind(await sha256Hex(token)).first("used_at")).toBeNull();
    const res = await postForm("/api/admin/verify", { token }); // the person's click still works
    expect(res.status).toBe(200);
    expect(res.headers.get("Set-Cookie")).toContain("__Host-sid=");
  });

  it("expires idle and too-old sessions", async () => {
    const { cookie } = await signIn();
    const req = new Request(ORIGIN, { headers: { Cookie: cookie } });
    const row = await env.DB.prepare("SELECT created_at FROM sessions").first<{ created_at: number }>();
    expect(await readSession(env.DB, req, row!.created_at + IDLE_MS + 1)).toBeNull();
    const { cookie: c2 } = await signIn();
    await env.DB.prepare("UPDATE sessions SET last_seen_at = ?1").bind(Date.now()).run();
    expect(await readSession(env.DB, new Request(ORIGIN, { headers: { Cookie: c2 } }), Date.now() + ABSOLUTE_MS + 1)).toBeNull();
  });
});

describe("webhooks", () => {
  const secret = env.WEBHOOK_SECRET;
  async function signed(id: string, payload: object, ts = Math.floor(Date.now() / 1000)) {
    const raw = JSON.stringify(payload);
    const keyBytes = Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${raw}`));
    const sig = "v1," + btoa(String.fromCharCode(...new Uint8Array(mac)));
    return call("/api/webhooks/email", {
      method: "POST",
      headers: { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": sig },
      body: raw,
    });
  }

  it("unsubscribes on a complaint, and processes each event only once", async () => {
    await env.DB.prepare("INSERT INTO subscribers (email, status, created_at) VALUES ('c@example.com', 'active', 0)").run();
    const evt = { type: "email.complained", data: { to: ["c@example.com"] } };
    expect(await (await signed("evt_1", evt)).json()).toEqual({ ok: true });
    expect(await env.DB.prepare("SELECT status FROM subscribers WHERE email = 'c@example.com'").first("status")).toBe("complained");
    expect(await (await signed("evt_1", evt)).json()).toEqual({ ok: true, duplicate: true });
  });

  it("rejects bad signatures and old timestamps", async () => {
    const bad = await call("/api/webhooks/email", { method: "POST", headers: { "svix-id": "x", "svix-timestamp": "1", "svix-signature": "v1,AAAA" }, body: "{}" });
    expect(bad.status).toBe(400);
    expect((await signed("evt_old", {}, Math.floor(Date.now() / 1000) - 3600)).status).toBe(400);
  });
});

describe("limits and budgets", () => {
  it("rate limit windows reset", async () => {
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) await rateLimit(env.DB, "k", 3, 60, t);
    expect((await rateLimit(env.DB, "k", 3, 60, t)).allowed).toBe(false);
    expect((await rateLimit(env.DB, "k", 3, 60, t + 60)).allowed).toBe(true);
  });

  it("reserves budget atomically and fails closed at the cap", async () => {
    expect(await reserveBudget(env.DB, 5, 4.5, "ai", "2026-01-01")).toBe(true);
    expect(await reserveBudget(env.DB, 5, 0.4, "ai", "2026-01-01")).toBe(true);
    expect(await reserveBudget(env.DB, 5, 0.2, "ai", "2026-01-01")).toBe(false);
  });

  it("does not overspend under concurrent reservations", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => reserveBudget(env.DB, 1, 0.1, "ai", "2026-01-02")));
    expect(results.filter(Boolean).length).toBe(10);
    const spent = await env.DB.prepare("SELECT SUM(usd) AS s FROM spend WHERE day = '2026-01-02'").first<{ s: number }>();
    expect(spent!.s).toBeLessThanOrEqual(1.0000001);
  });
});
