import { env, SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiKey, revokeApiKey } from "../src/api-keys";
import { createInvite, revokeInvite, type Role } from "../src/invites";
import { createSession } from "../src/session";
import source from "../src/index.ts?raw";
import matrix from "./authz-matrix.json";

const ORIGIN = "http://localhost:8787";
const LEVELS = ["public", "signature", "session", "session+csrf"];
const routes = Object.entries(matrix.routes);
const inSource = [...source.matchAll(/^\s*case "([A-Z]+ \/[^"]*)"/gm)].map((m) => m[1]);

function call(route: string, headers: Record<string, string> = {}) {
  const [method, path] = route.split(" ");
  return SELF.fetch(new Request(ORIGIN + path, { method, headers: { "Content-Type": "application/json", ...headers }, ...(method === "GET" ? {} : { body: "{}" }) }));
}
async function signedIn() {
  const s = await createSession(env.DB, "admin-1");
  return { cookie: { Cookie: `__Host-sid=${s.id}`, "Sec-Fetch-Site": "same-origin" }, csrf: { "X-CSRF-Token": s.csrf } };
}

describe("route authorization matrix", () => {
  it("every route in the Worker is listed, and every listed route exists", () => {
    expect(inSource.length).toBeGreaterThan(5); // the parser still understands the router
    expect([...inSource].sort()).toEqual(Object.keys(matrix.routes).sort());
    for (const [route, level] of routes) expect(LEVELS, route).toContain(level);
  });

  it("signed-out callers get 401 on every route that needs a session, and only there", async () => {
    for (const [route, level] of routes) expect((await call(route)).status === 401, route).toBe(level.startsWith("session"));
  });

  it("a session without the CSRF token is refused on every route that needs one", async () => {
    for (const [route, level] of routes) {
      if (!level.startsWith("session")) continue;
      const { cookie, csrf } = await signedIn(); // fresh each time: logout routes end the session
      expect((await call(route, cookie)).status, route).toBe(level === "session+csrf" ? 403 : 200);
      expect((await call(route, { ...cookie, ...csrf })).status, route).toBe(200);
    }
  });

  it("being signed in does not replace the provider signature", async () => {
    for (const [route, level] of routes) {
      if (level !== "signature") continue;
      const { cookie, csrf } = await signedIn();
      const res = await call(route, { ...cookie, ...csrf });
      expect([res.status, await res.json()], route).toEqual([400, { error: "bad_signature" }]);
    }
  });
});

describe("tenant role matrix", () => {
  const T = "tenant-a";
  /** Every kind of caller. The last one is the owner of another tenant: the highest role, in the wrong place. */
  const callers = ["member", "admin", "owner", "outsider", "other-tenant-owner"];
  const invite = async (by: string, role: Role) => createInvite(env, { tenantId: T, inviterId: by, email: `${crypto.randomUUID()}@example.com`, role });
  const newKey = (by: string) => createApiKey(env, { tenantId: T, name: "k", scopes: ["subscribers:read"], createdBy: by });
  const must = <R extends { ok: boolean }>(r: R) => {
    if (!r.ok) throw new Error(`setup failed: ${JSON.stringify(r)}`);
    return r as Extract<R, { ok: true }>;
  };
  const operations: Record<keyof typeof matrix.tenantOperations, (by: string) => Promise<boolean>> = {
    "invite a member": async (by) => (await invite(by, "member")).ok,
    "invite an admin": async (by) => (await invite(by, "admin")).ok,
    "invite an owner": async (by) => (await invite(by, "owner")).ok,
    "revoke an invite": async (by) => revokeInvite(env, T, must(await invite("owner", "member")).id, by),
    "create an API key": async (by) => (await newKey(by)).ok,
    "revoke an API key": async (by) => revokeApiKey(env, T, must(await newKey("owner")).id, by),
  };

  beforeEach(async () => {
    for (const t of ["memberships", "invites", "api_keys"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
    const add = env.DB.prepare("INSERT INTO memberships (tenant_id, user_id, role, created_at) VALUES (?1, ?2, ?3, 1)");
    await env.DB.batch([...["member", "admin", "owner"].map((r) => add.bind(T, r, r)), add.bind("tenant-b", "other-tenant-owner", "owner")]);
  });

  it("each role can do exactly what the matrix says, and outsiders nothing", async () => {
    expect(Object.keys(operations).sort()).toEqual(Object.keys(matrix.tenantOperations).sort());
    for (const [op, allowed] of Object.entries(matrix.tenantOperations))
      for (const by of callers) expect(await operations[op as keyof typeof operations](by), `${by}: ${op}`).toBe(allowed.includes(by));
  });
});
