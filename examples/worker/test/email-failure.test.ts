import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

// Found by deploying the example for real: with email failing, the sign-in route answered 500 for an admin's
// address and 202 for any other, so an outage at the email provider told anyone who the admins are.
const ORIGIN = "https://app.example.com";
const live = { ...env, MODE: "live" as const, APP_ORIGIN: ORIGIN, TURNSTILE_SECRET: "t", EMAIL_SEND_KEY: "k", EMAIL_FROM: "noreply@example.com" };

/** Turnstile always passes; the email provider does whatever the test says. */
function providers(email: () => Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const host = new URL(input instanceof Request ? input.url : String(input)).hostname;
    return host === "challenges.cloudflare.com" ? Response.json({ success: true, hostname: "app.example.com" }) : email();
  });
}
async function ask(path: string, email: string, ip: string, e: typeof live = live) {
  const ctx = createExecutionContext();
  const req = new Request(ORIGIN + path, { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip }, body: JSON.stringify({ email, turnstile: "tok" }) });
  const res = await worker.fetch(req, e, ctx);
  return { status: res.status, body: await res.text(), done: () => waitOnExecutionContext(ctx) };
}
const errorCount = () => env.DB.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM error_counts").first<number>("n");

let errors: string[] = [];
beforeEach(async () => {
  errors = [];
  for (const t of ["subscribers", "rate_limits", "magic_links", "admins", "error_counts", "alert_state"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
  await env.DB.prepare("INSERT INTO admins (id, email) VALUES ('a1', 'boss@example.com')").run();
  vi.spyOn(console, "error").mockImplementation((line) => void errors.push(String(line)));
});
afterEach(() => vi.restoreAllMocks());

describe("when email delivery fails", () => {
  it("the sign-in route answers the same for an admin and a stranger", async () => {
    providers(async () => new Response("down", { status: 503 }));
    const admin = await ask("/api/admin/magic-link", "boss@example.com", "1.1.1.1");
    const stranger = await ask("/api/admin/magic-link", "nobody@example.com", "2.2.2.2");
    expect([admin.status, admin.body]).toEqual([202, stranger.body]);
    expect(stranger.status).toBe(202);
    await admin.done();
    expect(await errorCount()).toBe(1); // hidden from the caller, not from you: it still counts towards the alert
  });

  it("signup answers the same for a new and an already active address", async () => {
    providers(async () => new Response("down", { status: 503 }));
    await env.DB.prepare("INSERT INTO subscribers (email, status, created_at) VALUES ('old@example.com', 'active', 1)").run();
    const fresh = await ask("/api/subscribe", "new@example.com", "1.1.1.1");
    const active = await ask("/api/subscribe", "old@example.com", "2.2.2.2");
    expect([fresh.status, fresh.body]).toEqual([active.status, active.body]);
    await fresh.done();
  });

  it("the response does not wait for the email provider, so its delay is not a signal either", async () => {
    let release = (_: Response) => {};
    providers(() => new Promise<Response>((r) => (release = r)));
    const admin = await ask("/api/admin/magic-link", "boss@example.com", "1.1.1.1"); // would hang here if awaited
    expect(admin.status).toBe(202);
    release(new Response("{}"));
    await admin.done();
    expect(await errorCount()).toBe(0);
  });

  it("a missing EMAIL_FROM is named in the log instead of failing at the provider", async () => {
    const spy = providers(async () => new Response("{}"));
    const res = await ask("/api/admin/magic-link", "boss@example.com", "1.1.1.1", { ...live, EMAIL_FROM: undefined as never });
    await res.done();
    expect(res.status).toBe(202);
    expect(errors.join()).toContain("EMAIL_FROM");
    expect(errors.join()).not.toContain("boss@example.com");
    expect(spy.mock.calls.every(([u]) => !String(u).includes("resend.com"))).toBe(true);
  });
});
