import { describe, expect, it } from "vitest";
import { isAuthorizedCron } from "../lib/cron-auth";
import { classify, safeNext, unauthenticatedResponse } from "../lib/route-policy";
import { buildCsp, SECURITY_HEADERS } from "../lib/security-headers";
import { featureEnabled, leakedPublicSecrets, requireServerEnv } from "../lib/env";

const SECRET = "x".repeat(40);
const cronReq = (auth?: string) => new Request("https://app.example.com/api/cron/cleanup", { headers: auth ? { authorization: auth } : {} });

describe("cron auth", () => {
  it("accepts the right bearer secret", () => expect(isAuthorizedCron(cronReq(`Bearer ${SECRET}`), SECRET)).toBe(true));
  it("rejects a wrong secret", () => expect(isAuthorizedCron(cronReq("Bearer nope"), SECRET)).toBe(false));
  it("fails closed when the secret is not configured", () => {
    expect(isAuthorizedCron(cronReq("Bearer "), undefined)).toBe(false);
    expect(isAuthorizedCron(cronReq("Bearer "), "")).toBe(false);
  });
  it("refuses weak secrets", () => expect(isAuthorizedCron(cronReq("Bearer short"), "short")).toBe(false));
});

describe("route policy", () => {
  it("classifies machine, public and protected paths", () => {
    expect(classify("/api/cron/cleanup")).toBe("machine");
    expect(classify("/api/webhooks/stripe")).toBe("machine");
    expect(classify("/login")).toBe("public");
    expect(classify("/dashboard")).toBe("needs-session");
    expect(classify("/api/users")).toBe("needs-session");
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
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/%09/evil.com".replace("%09", "\t"), null])
      expect(safeNext(bad)).toBe("/");
    expect(safeNext("/a?b=1#c")).toBe("/a?b=1#c");
  });
});

describe("headers and CSP", () => {
  it("sets the baseline headers", () => {
    const keys = SECURITY_HEADERS.map((h) => h.key);
    for (const k of ["Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) expect(keys).toContain(k);
  });
  it("pins connect-src to one database host and uses a nonce", () => {
    const csp = buildCsp("abc", "proj.supabase.co");
    expect(csp).toContain("'nonce-abc'");
    expect(csp).toContain("connect-src 'self' https://proj.supabase.co wss://proj.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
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
