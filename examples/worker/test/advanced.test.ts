import { env, SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { appendAudit, verifyAuditChain } from "../src/audit-log";
import { keyedHash } from "../src/crypto";
import { decryptForUser, encryptForUser, KeyShreddedError, rewrapUserKeys, shredUser } from "../src/crypto-shred";
import { MAX_REPORT_BYTES, storeCspReports } from "../src/csp-report";
import { applyPrivacySignals, gpcOptOut } from "../src/gpc";
import { isCanaryKey, isHoneypotPath } from "../src/honeytoken";

const ORIGIN = "http://localhost:8787";
const call = (path: string, init: RequestInit = {}) => SELF.fetch(new Request(ORIGIN + path, init));
const VALID_TOKEN = "a".repeat(43);

beforeEach(async () => {
  for (const t of ["audit_log", "audit_checkpoint", "user_keys", "csp_reports", "rate_limits"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
});

describe("crypto-shredding", () => {
  it("round-trips and stores only the wrapped key, never the plaintext", async () => {
    const secret = "diagnosis: example-condition";
    const token = await encryptForUser(env, "user_a", secret);
    expect(token).toMatch(/^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    expect(token).not.toContain("diagnosis");
    expect(await decryptForUser(env, "user_a", token)).toBe(secret);

    const row = await env.DB.prepare("SELECT wrapped_key FROM user_keys WHERE user_id = 'user_a'").first<{ wrapped_key: string }>();
    expect(atob(row!.wrapped_key).length).toBe(40); // AES-KW output: a wrapped 32-byte key plus 8 bytes of integrity check
    const dump = JSON.stringify((await env.DB.prepare("SELECT * FROM user_keys").all()).results);
    expect(dump).not.toContain("diagnosis");
  });

  it("uses a fresh IV per encryption", async () => {
    const a = await encryptForUser(env, "user_a", "same");
    const b = await encryptForUser(env, "user_a", "same");
    expect(a).not.toBe(b);
  });

  it("does not let one user's key decrypt another user's data", async () => {
    const token = await encryptForUser(env, "user_a", "private to a");
    await encryptForUser(env, "user_b", "private to b"); // user_b has a key too
    await expect(decryptForUser(env, "user_b", token)).rejects.toThrow();
  });

  it("rejects tampered ciphertext", async () => {
    const token = await encryptForUser(env, "user_a", "hello");
    const [v, iv, ct] = token.split(".");
    const bytes = Uint8Array.from(atob(ct), (c) => c.charCodeAt(0));
    bytes[0] ^= 1;
    const tampered = `${v}.${iv}.${btoa(String.fromCharCode(...bytes))}`;
    await expect(decryptForUser(env, "user_a", tampered)).rejects.toThrow();
    await expect(decryptForUser(env, "user_a", "v2." + token.slice(3))).rejects.toThrow("Unsupported");
  });

  it("makes data unreadable after shredding and records the shredding", async () => {
    const token = await encryptForUser(env, "user_a", "erase me");
    expect(await shredUser(env, "user_a", "adm_1")).toBe(true);
    await expect(decryptForUser(env, "user_a", token)).rejects.toBeInstanceOf(KeyShreddedError);
    expect(await shredUser(env, "user_a", "adm_1")).toBe(false);
    const log = await env.DB.prepare("SELECT actor, action, target FROM audit_log").all();
    expect(log.results).toEqual([{ actor: "adm_1", action: "user.shredded", target: "user_a" }]);
  });

  it("creates exactly one key under concurrent first writes", async () => {
    const tokens = await Promise.all(Array.from({ length: 5 }, (_, i) => encryptForUser(env, "user_c", `m${i}`)));
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM user_keys WHERE user_id = 'user_c'").first("n")).toBe(1);
    for (const [i, t] of tokens.entries()) expect(await decryptForUser(env, "user_c", t)).toBe(`m${i}`);
  });
});

describe("master key rotation", () => {
  it("re-wraps every data key under a new DATA_KEK without losing data", async () => {
    const a = await encryptForUser(env, "user_a", "alpha");
    const b = await encryptForUser(env, "user_b", "beta");
    const next = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const rotating = { ...env, DATA_KEK: next, DATA_KEK_PREVIOUS: env.DATA_KEK };

    expect(await decryptForUser(rotating, "user_a", a)).toBe("alpha"); // reads keep working mid-rotation
    expect(await rewrapUserKeys(rotating, 1)).toEqual({ rewrapped: 2, alreadyCurrent: 0 });
    expect(await rewrapUserKeys(rotating, 1)).toEqual({ rewrapped: 0, alreadyCurrent: 2 }); // safe to re-run

    const done = { ...env, DATA_KEK: next, DATA_KEK_PREVIOUS: undefined };
    expect(await decryptForUser(done, "user_a", a)).toBe("alpha");
    expect(await decryptForUser(done, "user_b", b)).toBe("beta");
    await expect(decryptForUser(env, "user_a", a)).rejects.toThrow(); // the old master key is now useless
  });
});

describe("tamper-evident audit log", () => {
  async function seed() {
    for (const action of ["login", "export", "delete_list", "logout"]) await appendAudit(env, { actor: "adm_1", action, detail: { n: 1 } });
    return (await env.DB.prepare("SELECT id FROM audit_log ORDER BY id").all<{ id: number }>()).results.map((r) => r.id);
  }

  it("verifies an intact chain", async () => {
    await seed();
    expect(await verifyAuditChain(env)).toMatchObject({ ok: true });
  });

  it("detects an edited row", async () => {
    const ids = await seed();
    // Someone with database access rewrites history:
    await env.DB.prepare("UPDATE audit_log SET detail = '{\"n\":2}' WHERE id = ?1").bind(ids[1]).run();
    expect(await verifyAuditChain(env)).toEqual({ ok: false, brokenAt: ids[1] });
  });

  it("detects a deleted middle row", async () => {
    const ids = await seed();
    await env.DB.prepare("DELETE FROM audit_log WHERE id = ?1").bind(ids[1]).run();
    expect(await verifyAuditChain(env)).toEqual({ ok: false, brokenAt: ids[2] });
  });

  it("does not fork under concurrent appends", async () => {
    await Promise.all(Array.from({ length: 8 }, (_, i) => appendAudit(env, { actor: "w", action: `a${i}` })));
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first("n")).toBe(8);
    expect(await verifyAuditChain(env)).toMatchObject({ ok: true });
  });

  it("verifies across pages", async () => {
    await seed();
    expect(await verifyAuditChain(env, 2)).toMatchObject({ ok: true });
  });
});

describe("honeytokens", () => {
  it("matches decoy paths only", () => {
    for (const p of ["/.env", "/wp-admin", "/wp-admin/install.php", "/admin/backup.sql", "/api/internal/export", "/.ENV"])
      expect(isHoneypotPath(p)).toBe(true);
    for (const p of ["/", "/api/subscribe", "/api/admin/export"]) expect(isHoneypotPath(p)).toBe(false);
    expect(isCanaryKey(env, "not-the-canary")).toBe(false);
    expect(isCanaryKey(env, env.CANARY_API_KEY)).toBe(true);
  });

  it("answers a decoy path with a normal 404 and logs a hashed IP", async () => {
    const res = await call("/.env?x=secret-in-query", { headers: { "CF-Connecting-IP": "203.0.113.7" } });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" }); // same body as any unknown path

    const row = await env.DB.prepare("SELECT action, ip, detail FROM audit_log").first<{ action: string; ip: string; detail: string }>();
    expect(row!.action).toBe("honeypot.hit");
    expect(row!.ip).toBe(await keyedHash(env.IP_HASH_KEY, "203.0.113.7"));
    expect(row!.ip).not.toContain("203.0.113.7");
    expect(row!.detail).toContain('"path":"/.env"');
    expect(row!.detail).not.toContain("secret-in-query");
    expect(await verifyAuditChain(env)).toMatchObject({ ok: true });
  });

  it("caps logging for a noisy scanner", async () => {
    for (let i = 0; i < 6; i++) await call("/wp-login.php", { headers: { "CF-Connecting-IP": "198.51.100.1" } });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first("n")).toBe(3);
  });

  it("leaves normal paths alone", async () => {
    expect((await call("/nope")).status).toBe(404);
    expect((await call(`/api/confirm?token=${VALID_TOKEN}`)).status).toBe(200);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first("n")).toBe(0);
  });

  it("raises the alert when the canary key is used as a Bearer token", async () => {
    const res = await call("/api/admin/export", { method: "POST", headers: { Authorization: `Bearer ${env.CANARY_API_KEY}` } });
    expect(res.status).toBe(404);
    const row = await env.DB.prepare("SELECT action, detail FROM audit_log").first<{ action: string; detail: string }>();
    expect(row!.action).toBe("honeypot.hit");
    expect(row!.detail).toContain('"kind":"canary_key"');
  });
});

describe("Global Privacy Control", () => {
  const withCookies = () => {
    const h = new Headers({ "Content-Type": "text/html" });
    h.append("Set-Cookie", "__Host-sid=abc; Path=/; Secure; HttpOnly");
    h.append("Set-Cookie", "_analytics=xyz; Path=/; Max-Age=31536000");
    return new Response("<p>hi</p>", { headers: h });
  };

  it("drops optional cookies and says so when Sec-GPC: 1 is sent", () => {
    const req = new Request(ORIGIN, { headers: { "Sec-GPC": "1" } });
    expect(gpcOptOut(req)).toBe(true);
    const res = applyPrivacySignals(req, withCookies());
    expect(res.headers.getSetCookie()).toEqual(["__Host-sid=abc; Path=/; Secure; HttpOnly"]);
    expect(res.headers.get("X-Privacy")).toBe("gpc-honored");
    expect(res.headers.get("Vary")).toContain("Sec-GPC");
  });

  it("changes nothing without the signal", () => {
    const req = new Request(ORIGIN);
    expect(gpcOptOut(req)).toBe(false);
    const res = applyPrivacySignals(req, withCookies());
    expect(res.headers.getSetCookie()).toHaveLength(2);
    expect(res.headers.get("X-Privacy")).toBeNull();
    // Vary on BOTH variants: a cache holding this cookie-setting version must not serve it to a GPC user.
    expect(res.headers.get("Vary")).toContain("Sec-GPC");
  });

  it("is applied to the Worker's HTML pages", async () => {
    const on = await call(`/api/confirm?token=${VALID_TOKEN}`, { headers: { "Sec-GPC": "1" } });
    expect(on.headers.get("X-Privacy")).toBe("gpc-honored");
    const off = await call(`/api/confirm?token=${VALID_TOKEN}`);
    expect(off.headers.get("X-Privacy")).toBeNull();
  });
});

describe("CSP reports", () => {
  const legacy = {
    "csp-report": {
      "document-uri": "https://app.example.com/account/settings?email=someone%40example.com",
      "violated-directive": "script-src-elem",
      "effective-directive": "script-src-elem",
      "blocked-uri": "https://evil.example.net/x.js?session=abc",
      disposition: "enforce",
    },
  };
  const post = (body: string, type: string) => call("/csp-report", { method: "POST", headers: { "Content-Type": type }, body });

  it("HTML pages ask browsers to send reports here", async () => {
    const res = await call(`/api/confirm?token=${VALID_TOKEN}`);
    expect(res.headers.get("Content-Security-Policy")).toContain("report-to csp-endpoint");
    expect(res.headers.get("Reporting-Endpoints")).toBe(`csp-endpoint="${ORIGIN}/csp-report"`);
  });

  it("stores a legacy report trimmed: origin and path only, no query strings", async () => {
    expect((await post(JSON.stringify(legacy), "application/csp-report")).status).toBe(204);
    const row = await env.DB.prepare("SELECT directive, blocked, path, disposition FROM csp_reports").first();
    expect(row).toEqual({ directive: "script-src-elem", blocked: "https://evil.example.net", path: "/account/settings", disposition: "enforce" });
    const dump = JSON.stringify((await env.DB.prepare("SELECT * FROM csp_reports").all()).results);
    expect(dump).not.toContain("someone");
    expect(dump).not.toContain("session=abc");
  });

  it("accepts the Reporting API format and ignores other report types", async () => {
    const body = [
      { type: "csp-violation", body: { documentURL: "https://app.example.com/a?t=1", effectiveDirective: "img-src", blockedURL: "inline", disposition: "report" } },
      { type: "deprecation", body: { id: "x" } },
    ];
    expect((await post(JSON.stringify(body), "application/reports+json")).status).toBe(204);
    const rows = (await env.DB.prepare("SELECT directive, blocked, path, disposition FROM csp_reports").all()).results;
    expect(rows).toEqual([{ directive: "img-src", blocked: "inline", path: "/a", disposition: "report" }]);
  });

  it("rejects oversized bodies with 413 and wrong content types with 415", async () => {
    const big = JSON.stringify({ "csp-report": { ...legacy["csp-report"], pad: "x".repeat(MAX_REPORT_BYTES) } });
    expect((await post(big, "application/csp-report")).status).toBe(413);
    expect((await post(JSON.stringify(legacy), "text/plain")).status).toBe(415);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM csp_reports").first("n")).toBe(0);
  });

  it("enforces the daily cap", async () => {
    const r = { directive: "script-src", blocked: "https://x.example", path: "/", disposition: "enforce" };
    const now = Date.UTC(2026, 0, 1);
    expect(await storeCspReports(env.DB, [r, r, r, r, r], 3, now)).toBe(3);
    expect(await storeCspReports(env.DB, [r], 3, now)).toBe(0);
    expect(await storeCspReports(env.DB, [r], 3, now + 86_400_000)).toBe(1); // a new day, a new budget
  });
});
