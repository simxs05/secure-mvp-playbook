import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { cronAuthResponse, isAuthorizedCron } from "../lib/cron-auth";
import { classify, safeNext, unauthenticatedResponse } from "../lib/route-policy";
import { buildCsp, nonceRequestHeaders, SECURITY_HEADERS } from "../lib/security-headers";
import { middleware } from "../middleware";
import { featureEnabled, leakedPublicSecrets, requireServerEnv } from "../lib/env";

const SECRET = "x".repeat(40);
const cronReq = (auth?: string) => new Request("https://app.example.com/api/cron/cleanup", { headers: auth ? { authorization: auth } : {} });

describe("cron auth", () => {
  it("accepts the right bearer secret", () => expect(isAuthorizedCron(cronReq(`Bearer ${SECRET}`), SECRET)).toBe(true));
  it("rejects a wrong secret", () => expect(isAuthorizedCron(cronReq("Bearer nope"), SECRET)).toBe(false));
  it("rejects a wrong secret of exactly the right length", () => {
    expect(isAuthorizedCron(cronReq(`Bearer ${"y".repeat(40)}`), SECRET)).toBe(false);
    expect(isAuthorizedCron(cronReq(`Bearer ${"x".repeat(39)}y`), SECRET)).toBe(false);
  });
  it("fails closed when the secret is not configured", () => {
    expect(isAuthorizedCron(cronReq("Bearer "), undefined)).toBe(false);
    expect(isAuthorizedCron(cronReq("Bearer "), "")).toBe(false);
  });
  it("refuses weak secrets", () => expect(isAuthorizedCron(cronReq("Bearer short"), "short")).toBe(false));
  it("a missing or too-short CRON_SECRET fails loudly with the reason, not a silent 401", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const secret of [undefined, "short"]) {
      const res = cronAuthResponse(cronReq(`Bearer ${secret}`), secret)!;
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe("cron_misconfigured");
    }
    expect(err).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(err.mock.calls)).not.toContain('"short"'); // the reason, never the value
    err.mockRestore();
    expect(cronAuthResponse(cronReq("Bearer nope"), SECRET)!.status).toBe(401);
    expect(cronAuthResponse(cronReq(`Bearer ${SECRET}`), SECRET)).toBeNull();
  });
});

describe("route policy", () => {
  it("classifies machine, public and protected paths", () => {
    expect(classify("/api/cron/cleanup")).toBe("machine");
    expect(classify("/api/webhooks/stripe")).toBe("machine");
    expect(classify("/login")).toBe("public");
    expect(classify("/dashboard")).toBe("needs-session");
    expect(classify("/api/users")).toBe("needs-session");
    // A machine prefix in the middle of a path must not skip the session gate.
    for (const p of ["/files/cron/x", "/x/api/cron/y", "/x/api/webhooks/y", "/x/api/v1/y", "/login/admin"]) expect(classify(p)).toBe("needs-session");
  });
  it("returns JSON 401 for APIs and a redirect for pages", async () => {
    const api = unauthenticatedResponse("/api/users", "https://app.example.com");
    expect(api.status).toBe(401);
    expect(await api.json()).toEqual({ error: "unauthorized" });
    const page = unauthenticatedResponse("/settings", "https://app.example.com");
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("https://app.example.com/login?next=%2Fsettings");
  });
  it("blocks open redirects in ?next=", () => {
    expect(safeNext("/settings")).toBe("/settings");
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", null])
      expect(safeNext(bad)).toBe("/");
    expect(safeNext("/a?b=1#c")).toBe("/a?b=1#c");
    for (const odd of ["/a\tb", "/a\nb", "/a\\b", "/a\x7fb"]) expect(safeNext(odd)).toBe("/"); // never normalised, always refused
  });
});

describe("headers and CSP", () => {
  it("sets the baseline headers", () => {
    // Values, not just names: "X-Frame-Options: ALLOWALL" is present and useless.
    expect(Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]))).toEqual({
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
  });
  it("pins connect-src to one database host and uses a nonce", () => {
    const csp = buildCsp("abc", "proj.supabase.co");
    expect(csp).toContain("'nonce-abc'");
    expect(csp).toContain("connect-src 'self' https://proj.supabase.co wss://proj.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });
  it("the CSP is exactly the intended policy, directive by directive", () => {
    expect(buildCsp("abc", "db.test").split("; ")).toEqual([
      "default-src 'self'",
      "script-src 'self' 'nonce-abc' 'strict-dynamic'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self' https://db.test wss://db.test",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ]);
  });
  it("middleware forwards the CSP on the request headers with the same nonce, where Next.js reads it", () => {
    const incoming = new Headers({ cookie: "a=b", "content-security-policy": "script-src 'nonce-attacker'", "x-nonce": "attacker" });
    const csp = buildCsp("n0nce", "proj.supabase.co");
    const fwd = nonceRequestHeaders(incoming, "n0nce", csp);
    expect(fwd.get("x-nonce")).toBe("n0nce");
    expect(fwd.get("content-security-policy")).toBe(csp);
    expect(fwd.get("content-security-policy")).toContain("'nonce-n0nce'");
    expect(fwd.get("cookie")).toBe("a=b"); // everything else passes through
    // And the real middleware does it: Next encodes forwarded request headers as x-middleware-request-*.
    const res = middleware(new NextRequest("https://app.example.com/", { headers: { "content-security-policy": "script-src 'nonce-attacker'" } }));
    const sent = res.headers.get("content-security-policy");
    expect(sent).toMatch(/'nonce-[A-Za-z0-9+/=]{40,}'/);
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(sent);
    expect(sent).toContain(`'nonce-${res.headers.get("x-middleware-request-x-nonce")}'`);
  });
});

describe("middleware", () => {
  const get = (path: string, cookie?: string) => middleware(new NextRequest(`https://app.example.com${path}`, { headers: cookie ? { cookie } : {} }));
  it("stops signed-out visitors and lets a session cookie through to the handler's own check", () => {
    expect(get("/dashboard").status).toBe(307);
    expect(get("/api/users").status).toBe(401);
    expect(get("/dashboard", "session=x").status).toBe(307); // only the __Host- cookie counts
    expect(get("/dashboard", "__Host-session=x").status).toBe(200);
    expect(get("/login").status).toBe(200);
  });
  it("uses a new nonce for every request", () => {
    expect(get("/").headers.get("content-security-policy")).not.toBe(get("/").headers.get("content-security-policy"));
  });
});

describe("environment", () => {
  it("refuses to read server secrets through NEXT_PUBLIC_", () => {
    expect(() => requireServerEnv("NEXT_PUBLIC_SUPABASE_URL", {})).toThrow(/public/);
  });
  it("fails loudly and names a missing variable", () => {
    expect(() => requireServerEnv("CRON_SECRET", {})).toThrow("Missing required env var CRON_SECRET");
  });
  it("flags NEXT_PUBLIC_ variables that look like secrets", () => {
    expect(leakedPublicSecrets({ NEXT_PUBLIC_SUPABASE_URL: "x", NEXT_PUBLIC_SERVICE_ROLE_KEY: "y", NEXT_PUBLIC_STRIPE_SECRET: "z" }))
      .toEqual(["NEXT_PUBLIC_SERVICE_ROLE_KEY", "NEXT_PUBLIC_STRIPE_SECRET"]);
  });
  it("hides features whose secrets are missing", () => {
    expect(featureEnabled(["A", "B"], { A: "1" })).toBe(false);
    expect(featureEnabled(["A"], { A: "1" })).toBe(true);
  });
});
