import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendAudit, verifyAuditChainFrom } from "../src/audit-log";
import { CANARY_DAILY_CAP } from "../src/honeytoken";
import { reserveBudgetOrAlert } from "../src/cost-cap";
import {
  ALERT_COOLDOWN_MS,
  ALERT_RETRY_AFTER_FAILURE_MS,
  alert,
  healthCheck,
  isSensitiveKey,
  log,
  recordServerError,
  redact,
  redactString,
  runScheduledChecks,
} from "../src/observability";
import { verifyWebhook } from "../src/webhook-verify";
import { verifyTurnstile } from "../src/turnstile";
import { sendEmail } from "../src/email";

const ORIGIN = "http://localhost:8787";
const call = (path: string, init: RequestInit = {}) => SELF.fetch(new Request(ORIGIN + path, init));
const T = 1_800_000_000_000; // a fixed clock, aligned to a minute
const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// Built at runtime so no token-shaped string is ever committed.
const fakeJwt = () => [b64url('{"alg":"HS256","typ":"JWT"}'), b64url('{"role":"service_role","iss":"example"}'), b64url("not-a-real-signature")].join(".");
const alertSecret = () => "whsec_" + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
const HOOK = "https://hooks.example.com/services/test";

beforeEach(async () => {
  for (const t of ["alert_state", "error_counts", "audit_log", "audit_checkpoint", "spend", "rate_limits"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => vi.restoreAllMocks());

describe("log redaction", () => {
  it("scrubs emails, IPs, bearer tokens, JWTs and known key formats from strings", () => {
    const jwt = fakeJwt();
    const live = "sk_live_" + "x".repeat(24);
    const out = redactString(`jane.doe@example.com from 203.0.113.7 and 2001:db8::1 sent Bearer abc.def ${jwt} ${live}`);
    for (const raw of ["jane.doe@example.com", "203.0.113.7", "2001:db8::1", "abc.def", jwt, live]) expect(out).not.toContain(raw);
    expect(out).toBe("[email] from [ip] and [ip] sent Bearer [redacted] [jwt] [secret]");
  });

  it("keeps ordinary text, paths, clock times and timestamps", () => {
    const text = "POST /api/admin/magic-link at 12:30:45 (2026-12-21T23:00:07.000Z) took 35 ms, status 500";
    expect(redactString(text)).toBe(text);
  });

  it("drops the value of tokens in query strings and cookies but keeps the names", () => {
    expect(redactString("/api/confirm?token=abcdefghij&utm=x")).toBe("/api/confirm?token=[redacted]&utm=x");
    expect(redactString("__Host-sid=Zm9vYmFy; theme=dark")).toBe("__Host-sid=[redacted]; theme=dark");
  });

  it("replaces long hex and long random-looking runs", () => {
    expect(redactString("hash " + "ab12".repeat(16))).toBe("hash [hex]");
    expect(redactString("opaque " + "Xy7".repeat(15))).toBe("opaque [b64]");
  });

  it("drops sensitive fields whole, at any depth, and keeps the rest", () => {
    expect(
      redact({
        password: "hunter2",
        apiKey: "k",
        headers: { cookie: "__Host-sid=xyz", "x-api-key": "k", accept: "application/json" },
        session_id: "s",
        nested: [{ secret: "s", note: "write to a@b.co" }],
        user: { email: "a@b.co", plan: "free" },
        kind: "honeypot",
        count: 3,
        ok: true,
      }),
    ).toEqual({
      password: "[redacted]",
      apiKey: "[redacted]",
      headers: { cookie: "[redacted]", "x-api-key": "[redacted]", accept: "application/json" },
      session_id: "[redacted]",
      nested: [{ secret: "[redacted]", note: "write to [email]" }],
      user: { email: "[redacted]", plan: "free" },
      kind: "honeypot",
      count: 3,
      ok: true,
    });
    expect(isSensitiveKey("monkey")).toBe(false);
    expect(isSensitiveKey("CF-Connecting-IP")).toBe(true);
  });

  it("replaces a PEM private key whole, including its short last line", () => {
    const label = ["PRIVATE", "KEY"].join(" "); // assembled at runtime so no key-shaped text is committed
    const line = (n: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))));
    const pem = [`-----BEGIN ${label}-----`, line(48), line(48), line(9), `-----END ${label}-----`].join("\n");
    expect(redactString(`config error: ${pem} (see docs)`)).toBe("config error: [private-key] (see docs)");
  });

  it("stamps every log line in UTC (ISO 8601 ending in Z)", () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    const line = JSON.parse(log("tick"));
    expect(line.ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Math.abs(Date.parse(line.ts) - Date.now())).toBeLessThan(60_000);
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("reduces errors to name and scrubbed message", () => {
    expect(redact(new Error("send failed for a@b.co"))).toEqual({ name: "Error", message: "send failed for [email]" });
  });

  it("writes one JSON line per event, redacted, at the right level", () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    log("signup", { email: "x@y.com", path: "/api/subscribe", ms: 12 });
    const line = JSON.parse(info.mock.calls[0][0] as string);
    expect(line).toMatchObject({ level: "info", event: "signup", email: "[redacted]", path: "/api/subscribe", ms: 12 });
    expect(typeof line.ts).toBe("string");
    log("boom", { error: new Error("at 10.0.0.1") }, "error");
    expect(error.mock.calls[0][0]).not.toContain("10.0.0.1");
    // Log injection: a newline in a field can't start a fake second entry.
    expect(log("x", { note: "a\n{\"event\":\"forged\"}" })).not.toContain("\n");
  });
});

describe("alerts", () => {
  const withHook = (extra: Record<string, string | undefined> = {}) => ({ ...env, ALERT_WEBHOOK_URL: HOOK, ...extra });
  const okFetch = () => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});

  it("sends one signed, Slack-compatible message without raw personal data", async () => {
    quiet();
    const fetchSpy = okFetch();
    const secret = alertSecret();
    const result = await alert(
      withHook({ ALERT_WEBHOOK_SECRET: secret }),
      "canary_key",
      { path: "/api/admin/export", email: "victim@example.com", note: "from 198.51.100.4 with Bearer abcdef123" },
      { now: T },
    );
    expect(result).toBe("sent");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(HOOK);
    expect(init.redirect).toBe("manual");
    const body = init.body as string;
    expect(Object.keys(JSON.parse(body))).toEqual(["text"]);
    expect(body).toContain("[canary_key]");
    for (const raw of ["victim@example.com", "198.51.100.4", "abcdef123"]) expect(body).not.toContain(raw);
    // The receiver can verify it with the same code that verifies incoming webhooks.
    expect(await verifyWebhook(body, new Headers(init.headers), secret, Math.floor(T / 1000))).toBe(true);
  });

  it("respects the per-kind cooldown and reports what it held back", async () => {
    quiet();
    const fetchSpy = okFetch();
    expect(await alert(withHook(), "honeypot", { path: "/.env" }, { now: T })).toBe("sent");
    expect(await alert(withHook(), "honeypot", { path: "/.env" }, { now: T + 60_000 })).toBe("cooldown");
    expect(await alert(withHook(), "cost_cap", { label: "ai" }, { now: T + 60_000 })).toBe("sent"); // other kinds are independent
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(await alert(withHook(), "honeypot", { path: "/.env" }, { now: T + ALERT_COOLDOWN_MS + 1 })).toBe("sent");
    expect((fetchSpy.mock.calls[2][1] as RequestInit).body).toContain("+1 more during the cooldown");
  });

  it("sends exactly one alert when a flood arrives at once", async () => {
    quiet();
    const fetchSpy = okFetch();
    const results = await Promise.all(Array.from({ length: 10 }, () => alert(withHook(), "error_spike", {}, { now: T })));
    expect(results.filter((r) => r === "sent").length).toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("logs only when no webhook is configured", async () => {
    const warn = quiet();
    const fetchSpy = okFetch();
    expect(await alert({ ...env, ALERT_WEBHOOK_URL: undefined }, "honeypot", { path: "/wp-admin" }, { now: T })).toBe("no_webhook");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(JSON.parse(warn.mock.calls[0][0] as string)).toMatchObject({ event: "alert", kind: "honeypot" });
  });

  it("refuses a non-https URL and never throws when delivery fails", async () => {
    quiet();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
    expect(await alert(withHook({ ALERT_WEBHOOK_URL: "http://hooks.example.com/x" }), "honeypot", {}, { now: T })).toBe("failed");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await alert(withHook(), "cost_cap", {}, { now: T })).toBe("failed");
  });

  it("a failed delivery does not mute the kind for the whole cooldown", async () => {
    quiet();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("down", { status: 503 }));
    expect(await alert(withHook(), "error_spike", {}, { now: T })).toBe("failed");
    fetchSpy.mockResolvedValue(new Response("ok"));
    // Not on every event (a dead webhook must not be hammered), but within a minute, not 15.
    expect(await alert(withHook(), "error_spike", {}, { now: T + 1000 })).toBe("cooldown");
    expect(await alert(withHook(), "error_spike", {}, { now: T + ALERT_RETRY_AFTER_FAILURE_MS })).toBe("sent");
    expect(ALERT_RETRY_AFTER_FAILURE_MS).toBeLessThan(ALERT_COOLDOWN_MS);
    // The retry reports the failed alert and the one held back.
    expect((fetchSpy.mock.calls[1][1] as RequestInit).body).toContain("+2 more during the cooldown");
  });
});

describe("alert wiring", () => {
  const kinds = async () =>
    ((await env.DB.prepare("SELECT kind FROM alert_state ORDER BY kind").all<{ kind: string }>()).results ?? []).map((r) => r.kind);

  it("a decoy path and the canary key each raise their own alert", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await call("/.env", { headers: { "CF-Connecting-IP": "203.0.113.9" } })).status).toBe(404);
    expect((await call("/api/admin/export", { method: "POST", headers: { Authorization: `Bearer ${env.CANARY_API_KEY}` } })).status).toBe(404);
    expect(await kinds()).toEqual(["canary_key", "honeypot"]);
  });

  it("a refusal at the cost cap raises one alert, then counts the rest", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await reserveBudgetOrAlert(env, 1, 0.9, "ai", "2026-02-01")).toBe(true);
    expect(await reserveBudgetOrAlert(env, 1, 0.2, "ai", "2026-02-01")).toBe(false);
    expect(await reserveBudgetOrAlert(env, 1, 0.2, "ai", "2026-02-01")).toBe(false);
    expect(await env.DB.prepare("SELECT kind, suppressed FROM alert_state").all()).toMatchObject({ results: [{ kind: "cost_cap", suppressed: 1 }] });
  });

  it("raises error_spike once the rolling five-minute 5xx count reaches the threshold", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const e = { ...env, ERROR_SPIKE_THRESHOLD: "5" };
    for (let i = 0; i < 4; i++) expect((await recordServerError(e, T + i * 30_000)).raised).toBe(false);
    expect(await recordServerError(e, T + 4 * 30_000)).toEqual({ count: 5, raised: true });
    expect(await kinds()).toEqual(["error_spike"]);
  });

  it("forgets errors older than five minutes", async () => {
    const e = { ...env, ERROR_SPIKE_THRESHOLD: "5" };
    for (let i = 0; i < 4; i++) await recordServerError(e, T);
    expect(await recordServerError(e, T + 5 * 60_000)).toEqual({ count: 1, raised: false });
  });

  it("turns a thrown error into a generic 500, counts it, and logs it without personal data", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await env.DB.prepare("ALTER TABLE rate_limits RENAME TO rate_limits_away").run();
    try {
      const res = await call("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.44" },
        body: JSON.stringify({ email: "person@example.com", turnstile: "mock-pass" }),
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "internal" });
    } finally {
      await env.DB.prepare("ALTER TABLE rate_limits_away RENAME TO rate_limits").run();
    }
    expect(await env.DB.prepare("SELECT SUM(count) AS n FROM error_counts").first("n")).toBe(1);
    const line = error.mock.calls.map((c) => String(c[0])).find((l) => l.includes("request.error"));
    expect(line).toBeDefined();
    expect(line).toContain('"path":"/api/subscribe"');
    expect(line).not.toContain("person@example.com");
    expect(line).not.toContain("192.0.2.44");
  });

  it("logs failed sign-ins and denied admin requests without the token or session", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const token = "z".repeat(43);
    await call("/api/admin/verify", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `token=${token}` });
    await call("/api/admin/export", { method: "POST", headers: { Cookie: `__Host-sid=${"y".repeat(43)}` } });
    const lines = warn.mock.calls.map((c) => JSON.parse(String(c[0])));
    expect(lines).toEqual([
      expect.objectContaining({ event: "auth.failed", reason: "invalid_or_used_link" }),
      expect.objectContaining({ event: "authz.denied", path: "/api/admin/export", status: 401 }),
    ]);
    expect(JSON.stringify(lines)).not.toContain(token);
    expect(JSON.stringify(lines)).not.toContain("y".repeat(43));
  });

  it("the scheduled check alerts when the audit chain is broken", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const action of ["login", "export"]) await appendAudit(env, { actor: "adm_1", action });
    expect(await runScheduledChecks(env)).toEqual({ auditChain: "ok" });
    expect(await kinds()).toEqual([]);
    await env.DB.prepare("UPDATE audit_log SET actor = 'someone_else' WHERE id = (SELECT MIN(id) FROM audit_log)").run();
    // The 30-minute run only walks rows after its checkpoint; the daily full run finds the edit.
    expect(await runScheduledChecks(env, { full: true })).toEqual({ auditChain: "broken" });
    expect(await kinds()).toEqual(["audit_chain_broken"]);
  });

  it("the 30-minute check walks only rows added since its checkpoint, and still catches edits to them", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 5; i++) await appendAudit(env, { actor: "adm_1", action: `a${i}` });
    expect(await verifyAuditChainFrom(env)).toMatchObject({ ok: true });
    const cp = await env.DB.prepare("SELECT last_id FROM audit_checkpoint").first<number>("last_id");
    expect(cp).toBe(await env.DB.prepare("SELECT MAX(id) AS m FROM audit_log").first("m"));
    // Only new rows are read: deleting a row before the checkpoint goes unnoticed by the quick check
    // (the daily full walk catches it), which shows the quick check doesn't re-read old rows.
    for (let i = 0; i < 3; i++) await appendAudit(env, { actor: "adm_1", action: `b${i}` });
    const first = await env.DB.prepare("SELECT MIN(id) AS m FROM audit_log").first<number>("m");
    await env.DB.prepare("UPDATE audit_log SET actor = 'early-edit' WHERE id = ?1").bind(first).run();
    expect(await verifyAuditChainFrom(env)).toMatchObject({ ok: true });
    expect(await verifyAuditChainFrom(env, { full: true })).toEqual({ ok: false, brokenAt: first });
    await env.DB.prepare("UPDATE audit_log SET actor = 'adm_1' WHERE id = ?1").bind(first).run();
    // An edit to a row after the checkpoint, or to the checkpoint row itself, is still caught.
    await appendAudit(env, { actor: "adm_1", action: "c0" });
    await env.DB.prepare("UPDATE audit_log SET actor = 'x' WHERE id = (SELECT MAX(id) FROM audit_log)").run();
    expect(await runScheduledChecks(env)).toEqual({ auditChain: "broken" });
    await env.DB.prepare("DELETE FROM alert_state").run();
    const last = await env.DB.prepare("SELECT last_id FROM audit_checkpoint").first<number>("last_id");
    await env.DB.prepare("UPDATE audit_log SET actor = 'y' WHERE id = ?1").bind(last).run();
    expect(await verifyAuditChainFrom(env)).toEqual({ ok: false, brokenAt: last });
  });

  it("raises its own alert when the scheduled check itself fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { ...env, DB: new Proxy(env.DB, { get: (t, p) => (p === "prepare" ? (sql: string) => (sql.includes("audit_") ? (() => { throw new Error("D1 timeout"); })() : t.prepare(sql)) : Reflect.get(t, p)) }) };
    expect(await runScheduledChecks(broken)).toEqual({ auditChain: "error" });
    expect(await kinds()).toEqual(["audit_check_failed"]);
  });

  it("caps canary-key rows in the audit log but keeps alerting", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const day = Math.floor(Date.now() / 1000 / 86_400) * 86_400;
    await env.DB.prepare("INSERT INTO rate_limits (key, window, count) VALUES ('honey:canary', ?1, ?2)").bind(day, CANARY_DAILY_CAP).run();
    expect((await call("/api/admin/export", { method: "POST", headers: { Authorization: `Bearer ${env.CANARY_API_KEY}` } })).status).toBe(404);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first("n")).toBe(0);
    expect(await kinds()).toEqual(["canary_key"]);
  });
});

describe("outbound calls", () => {
  it("Turnstile verification does not follow redirects and checks success and hostname", async () => {
    const reply = (status: number, data: object = {}, headers: Record<string, string> = {}) =>
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(data), { status, headers }));
    let spy = reply(200, { success: true, hostname: "app.example.com" });
    expect(await verifyTurnstile("tok", "secret", "1.2.3.4", "app.example.com")).toBe(true);
    expect((spy.mock.calls[0][1] as RequestInit).redirect).toBe("manual");
    spy.mockRestore();
    spy = reply(200, { success: true, hostname: "evil.example" });
    expect(await verifyTurnstile("tok", "secret", "1.2.3.4", "app.example.com")).toBe(false); // solved on another site
    spy.mockRestore();
    spy = reply(200, { success: false, hostname: "app.example.com" });
    expect(await verifyTurnstile("tok", "secret", "1.2.3.4", "app.example.com")).toBe(false);
    spy.mockRestore();
    spy = reply(302, { success: true, hostname: "app.example.com" }, { Location: "https://elsewhere.example/" });
    expect(await verifyTurnstile("tok", "secret", "1.2.3.4", "app.example.com")).toBe(false); // a redirect is a failure
    spy.mockRestore();
    expect(await verifyTurnstile("", "secret", undefined, "app.example.com")).toBe(false);
  });

  it("live email sending does not follow redirects, so the API key is never replayed to another host", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 302, headers: { Location: "https://elsewhere.example/" } }));
    const live = { ...env, MODE: "live" as const, EMAIL_SEND_KEY: "test-key", EMAIL_FROM: "noreply@example.com" };
    await expect(sendEmail(live, "a@example.com", "Hi", "body")).rejects.toThrow("email send failed: 302");
    expect((spy.mock.calls[0][1] as RequestInit).redirect).toBe("manual");
  });
});

describe("health check", () => {
  it("GET /healthz answers {ok, db} and nothing else", async () => {
    const res = await call("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "ok" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("reports a database failure as 503 without any detail", async () => {
    const broken = {
      prepare: () => {
        throw new Error("D1_ERROR: internals at 10.0.0.1");
      },
    } as unknown as D1Database;
    const health = await healthCheck(broken);
    expect(health).toEqual({ status: 503, body: { ok: false, db: "error" } });
    expect(JSON.stringify(health)).not.toContain("internals");
  });
});
