import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiKey, LAST_USED_RESOLUTION_MS, listApiKeys, revokeApiKey, verifyApiKey } from "../src/api-keys";
import { sha256Hex } from "../src/crypto";
import { acceptInvite, createInvite, INVITE_TTL_MS, revokeInvite } from "../src/invites";
import { contentDisposition, downloadHeaders, MAX_UPLOAD_BYTES, readUploadBody, validateUpload } from "../src/upload";

const T = 1_800_000_000_000;

beforeEach(async () => {
  for (const t of ["memberships", "invites", "api_keys", "audit_log", "audit_checkpoint"]) await env.DB.prepare(`DELETE FROM ${t}`).run();
});

async function member(tenant: string, user: string, role: string) {
  await env.DB.prepare("INSERT INTO memberships (tenant_id, user_id, role, created_at) VALUES (?1, ?2, ?3, 0)").bind(tenant, user, role).run();
}
const roleIn = (tenant: string, user: string) =>
  env.DB.prepare("SELECT role FROM memberships WHERE tenant_id = ?1 AND user_id = ?2").bind(tenant, user).first<string>("role");

describe("team invites", () => {
  beforeEach(async () => {
    await member("t_a", "u_owner", "owner");
    await member("t_a", "u_admin", "admin");
    await member("t_a", "u_member", "member");
    await member("t_b", "u_b_owner", "owner");
  });

  it("stores only the hash of the invite token and lets the invited user join once", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "New@Example.com", role: "member" }, T);
    if (!inv.ok) throw new Error(inv.error);
    const row = await env.DB.prepare("SELECT token_hash, email FROM invites WHERE id = ?1").bind(inv.id).first<{ token_hash: string; email: string }>();
    expect(row!.token_hash).toBe(await sha256Hex(inv.token));
    expect(JSON.stringify(row)).not.toContain(inv.token);
    expect(row!.email).toBe("new@example.com");

    expect(await acceptInvite(env, inv.token, { id: "u_new", email: "new@example.com" }, T + 1)).toEqual({ ok: true, tenantId: "t_a", role: "member" });
    expect(await roleIn("t_a", "u_new")).toBe("member");
    expect(await acceptInvite(env, inv.token, { id: "u_new", email: "new@example.com" }, T + 2)).toEqual({ ok: false, error: "invalid_invite" });
  });

  it("refuses an invite accepted by a signed-in user with a different email, without burning it", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "right@example.com", role: "member" }, T);
    if (!inv.ok) throw new Error(inv.error);
    expect(await acceptInvite(env, inv.token, { id: "u_eve", email: "eve@example.com" }, T + 1)).toEqual({ ok: false, error: "invalid_invite" });
    expect(await roleIn("t_a", "u_eve")).toBeNull();
    expect((await acceptInvite(env, inv.token, { id: "u_right", email: "Right@Example.com" }, T + 2)).ok).toBe(true);
  });

  it("expires invites", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "late@example.com", role: "member" }, T);
    if (!inv.ok) throw new Error(inv.error);
    expect((await acceptInvite(env, inv.token, { id: "u_late", email: "late@example.com" }, T + INVITE_TTL_MS)).ok).toBe(false);
  });

  it("never grants a role above the inviter's, and members cannot invite", async () => {
    expect(await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "x@example.com", role: "owner" }, T)).toEqual({ ok: false, error: "role_too_high" });
    expect(await createInvite(env, { tenantId: "t_a", inviterId: "u_member", email: "x@example.com", role: "member" }, T)).toEqual({ ok: false, error: "forbidden" });
    expect(await createInvite(env, { tenantId: "t_a", inviterId: "u_b_owner", email: "x@example.com", role: "member" }, T)).toEqual({ ok: false, error: "forbidden" }); // not in t_a
    expect(await createInvite(env, { tenantId: "t_a", inviterId: "u_owner", email: "x@example.com", role: "superuser" as never }, T)).toEqual({
      ok: false,
      error: "invalid_role",
    });
    expect((await createInvite(env, { tenantId: "t_a", inviterId: "u_owner", email: "x@example.com", role: "owner" }, T)).ok).toBe(true);
  });

  it("re-checks the inviter's role at acceptance", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "adm2@example.com", role: "admin" }, T);
    if (!inv.ok) throw new Error(inv.error);
    await env.DB.prepare("UPDATE memberships SET role = 'member' WHERE tenant_id = 't_a' AND user_id = 'u_admin'").run(); // demoted after inviting
    expect((await acceptInvite(env, inv.token, { id: "u_adm2", email: "adm2@example.com" }, T + 1)).ok).toBe(false);
    expect(await roleIn("t_a", "u_adm2")).toBeNull();
  });

  it("re-checks at acceptance that the inviter still holds at least the invited role", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_owner", email: "own2@example.com", role: "owner" }, T);
    if (!inv.ok) throw new Error(inv.error);
    // Demoted to admin: may still invite, but no longer owner, so an owner invite from before must not work.
    await env.DB.prepare("UPDATE memberships SET role = 'admin' WHERE tenant_id = 't_a' AND user_id = 'u_owner'").run();
    expect((await acceptInvite(env, inv.token, { id: "u_own2", email: "own2@example.com" }, T + 1)).ok).toBe(false);
    expect(await roleIn("t_a", "u_own2")).toBeNull();
  });

  it("keeps only the newest invite per email, and revokes only within the tenant", async () => {
    const first = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "twice@example.com", role: "member" }, T);
    const second = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "twice@example.com", role: "member" }, T + 1);
    if (!first.ok || !second.ok) throw new Error("create failed");
    expect((await acceptInvite(env, first.token, { id: "u_twice", email: "twice@example.com" }, T + 2)).ok).toBe(false);

    expect(await revokeInvite(env, "t_b", second.id, "u_b_owner", T + 3)).toBe(false); // another tenant's admin
    expect(await revokeInvite(env, "t_a", second.id, "u_member", T + 3)).toBe(false); // a member
    expect(await revokeInvite(env, "t_a", second.id, "u_owner", T + 3)).toBe(true);
    expect((await acceptInvite(env, second.token, { id: "u_twice", email: "twice@example.com" }, T + 4)).ok).toBe(false);
  });

  it("does not change the role of someone already in the tenant", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_owner", email: "owner2@example.com", role: "member" }, T);
    if (!inv.ok) throw new Error(inv.error);
    expect((await acceptInvite(env, inv.token, { id: "u_admin", email: "owner2@example.com" }, T + 1)).ok).toBe(true);
    expect(await roleIn("t_a", "u_admin")).toBe("admin");
  });

  it("lets exactly one of many concurrent accepts succeed", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "race@example.com", role: "member" }, T);
    if (!inv.ok) throw new Error(inv.error);
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => acceptInvite(env, inv.token, { id: `u_race${i}`, email: "race@example.com" }, T + 1)));
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM memberships WHERE user_id LIKE 'u_race%'").first("n")).toBe(1);
  });

  it("writes invite creation and acceptance to the audit log", async () => {
    const inv = await createInvite(env, { tenantId: "t_a", inviterId: "u_admin", email: "aud@example.com", role: "member" }, T);
    if (!inv.ok) throw new Error(inv.error);
    await acceptInvite(env, inv.token, { id: "u_aud", email: "aud@example.com" }, T + 1);
    const log = await env.DB.prepare("SELECT actor, action FROM audit_log ORDER BY id").all();
    expect(log.results).toEqual([
      { actor: "u_admin", action: "invite.created" },
      { actor: "u_aud", action: "invite.accepted" },
    ]);
    expect(JSON.stringify((await env.DB.prepare("SELECT * FROM audit_log").all()).results)).not.toContain(inv.token);
  });
});

describe("API keys", () => {
  beforeEach(async () => {
    await member("t_a", "u_owner", "owner");
    await member("t_a", "u_admin", "admin");
    await member("t_a", "u_member", "member");
    await member("t_b", "u_b_owner", "owner");
  });

  async function newKey(scopes = ["subscribers:read"], tenantId = "t_a") {
    const k = await createApiKey(env, { tenantId, name: "Zapier", scopes, createdBy: tenantId === "t_a" ? "u_owner" : "u_b_owner" }, T);
    if (!k.ok) throw new Error(k.error);
    return k;
  }

  it("shows the key once and stores only a hash of its secret", async () => {
    const { id, key } = await newKey();
    expect(key).toMatch(/^smp_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/);
    expect(key.startsWith(`smp_${id}_`)).toBe(true);
    const dump = JSON.stringify((await env.DB.prepare("SELECT * FROM api_keys").all()).results);
    expect(dump).not.toContain(key.slice(17));
    expect(dump).toContain(await sha256Hex(key.slice(17)));
    const listed = JSON.stringify(await listApiKeys(env.DB, "t_a"));
    expect(listed).not.toContain(key.slice(17));
    expect(listed).not.toContain("secret_hash");
    expect(listed).toContain(`smp_${id}`);
  });

  it("accepts the right key and rejects wrong, malformed and unknown keys alike", async () => {
    const { key } = await newKey();
    expect(await verifyApiKey(env, key, "subscribers:read", T + 1)).toMatchObject({ ok: true, tenantId: "t_a" });
    const wrongSecret = key.slice(0, -1) + (key.endsWith("A") ? "B" : "A");
    const unknownId = "smp_000000000000_" + key.slice(17);
    for (const bad of [wrongSecret, unknownId, "smp_short", "", null, key + " "])
      expect(await verifyApiKey(env, bad, "subscribers:read", T + 1)).toEqual({ ok: false, status: 401, error: "invalid_key" });
  });

  it("enforces scopes and refuses scopes outside the allowlist", async () => {
    const { key } = await newKey(["subscribers:read"]);
    expect(await verifyApiKey(env, key, "subscribers:write", T + 1)).toEqual({ ok: false, status: 403, error: "insufficient_scope" });
    expect(await createApiKey(env, { tenantId: "t_a", name: "x", scopes: ["admin:*"], createdBy: "u_owner" }, T)).toEqual({ ok: false, error: "invalid_scopes" });
    expect(await createApiKey(env, { tenantId: "t_a", name: "x", scopes: [], createdBy: "u_owner" }, T)).toEqual({ ok: false, error: "invalid_scopes" });
  });

  it("stops working once revoked or expired, and only its own tenant can revoke it", async () => {
    const { id, key } = await newKey();
    expect(await revokeApiKey(env, "t_b", id, "u_b_owner", T + 1)).toBe(false);
    expect((await verifyApiKey(env, key, "subscribers:read", T + 2)).ok).toBe(true);
    expect(await revokeApiKey(env, "t_a", id, "u_owner", T + 3)).toBe(true);
    expect(await verifyApiKey(env, key, "subscribers:read", T + 4)).toEqual({ ok: false, status: 401, error: "invalid_key" });

    const exp = await createApiKey(env, { tenantId: "t_a", name: "temp", scopes: ["subscribers:read"], createdBy: "u_owner", expiresAt: T + 1000 }, T);
    if (!exp.ok) throw new Error(exp.error);
    expect((await verifyApiKey(env, exp.key, "subscribers:read", T + 999)).ok).toBe(true);
    expect((await verifyApiKey(env, exp.key, "subscribers:read", T + 1000)).ok).toBe(false);
  });

  it("only a tenant admin or owner can create or revoke a key", async () => {
    // A member, a user of another tenant and a stranger can't mint a key that acts for the whole tenant.
    for (const createdBy of ["u_member", "u_b_owner", "u_nobody"]) {
      expect(await createApiKey(env, { tenantId: "t_a", name: "x", scopes: ["subscribers:read"], createdBy }, T)).toEqual({ ok: false, error: "forbidden" });
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM api_keys").first("n")).toBe(0);
    const admin = await createApiKey(env, { tenantId: "t_a", name: "ok", scopes: ["subscribers:read"], createdBy: "u_admin" }, T);
    expect(admin.ok).toBe(true);
    const { id, key } = await newKey();
    // Nor revoke one: a member could otherwise cut off the tenant's integrations.
    expect(await revokeApiKey(env, "t_a", id, "u_member", T + 1)).toBe(false);
    expect((await verifyApiKey(env, key, "subscribers:read", T + 2)).ok).toBe(true);
    expect(await revokeApiKey(env, "t_a", id, "u_admin", T + 3)).toBe(true);
  });

  it("lists only the tenant's own keys", async () => {
    const a = await newKey(["subscribers:read"], "t_a");
    const b = await newKey(["subscribers:read"], "t_b");
    expect((await listApiKeys(env.DB, "t_a")).map((k) => k.id)).toEqual([a.id]);
    expect((await listApiKeys(env.DB, "t_b")).map((k) => k.id)).toEqual([b.id]);
  });

  it("builds key ids and secrets from crypto.getRandomValues, never Math.random", async () => {
    const rng = vi.spyOn(crypto, "getRandomValues").mockImplementation(((a: Uint8Array) => a.fill(0xab)) as never);
    const weak = vi.spyOn(Math, "random");
    try {
      const k = await newKey();
      expect(k.id).toBe("abababababab");
      expect(k.key).toBe(`smp_abababababab_${"q6ur".repeat(10)}q6s`);
      expect(weak).not.toHaveBeenCalled();
    } finally {
      rng.mockRestore();
      weak.mockRestore();
    }
  });

  it("records when a key was last used, at most once a minute", async () => {
    const { id, key } = await newKey();
    const lastUsed = () => env.DB.prepare("SELECT last_used_at FROM api_keys WHERE id = ?1").bind(id).first<number | null>("last_used_at");
    expect(await lastUsed()).toBeNull();
    await verifyApiKey(env, key, "subscribers:read", T + 10);
    expect(await lastUsed()).toBe(T + 10);
    await verifyApiKey(env, key, "subscribers:read", T + 20);
    expect(await lastUsed()).toBe(T + 10);
    await verifyApiKey(env, key, "subscribers:read", T + 10 + LAST_USED_RESOLUTION_MS);
    expect(await lastUsed()).toBe(T + 10 + LAST_USED_RESOLUTION_MS);
    const wrong = key.slice(0, -1) + (key.endsWith("A") ? "B" : "A");
    await verifyApiKey(env, wrong, "subscribers:read", T + 10 * LAST_USED_RESOLUTION_MS); // a failed attempt is not a use
    expect(await lastUsed()).toBe(T + 10 + LAST_USED_RESOLUTION_MS);
  });

  it("writes key creation and revocation to the audit log without the secret", async () => {
    const { id, key } = await newKey();
    await revokeApiKey(env, "t_a", id, "u_owner", T + 1);
    const rows = (await env.DB.prepare("SELECT actor, action, target, detail FROM audit_log ORDER BY id").all()).results;
    expect(rows.map((r) => r.action)).toEqual(["api_key.created", "api_key.revoked"]);
    expect(JSON.stringify(rows)).not.toContain(key.slice(17));
  });
});

describe("upload validation", () => {
  const bytes = (...parts: (number[] | string)[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
  const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "rest of image");
  const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], "jfif");

  it("accepts allowlisted types by their magic bytes and stores them under a random key", () => {
    const a = validateUpload(PNG, "../../etc/passwd.png");
    const b = validateUpload(PNG, "../../etc/passwd.png");
    expect(a).toMatchObject({ ok: true, mime: "image/png", ext: "png" });
    if (!a.ok || !b.ok) throw new Error("rejected");
    expect(a.key).toMatch(/^uploads\/[A-Za-z0-9_-]{22}\.png$/);
    expect(a.key).not.toContain("passwd");
    expect(a.key).not.toBe(b.key);
    expect(validateUpload(JPEG, "photo.JPEG")).toMatchObject({ ok: true, mime: "image/jpeg" });
    expect(validateUpload(bytes("%PDF-1.7\n"), "invoice.pdf")).toMatchObject({ ok: true, mime: "application/pdf" });
  });

  it("rejects SVG, HTML and unknown content whatever the file is called", () => {
    const svg = bytes('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    for (const name of ["logo.svg", "logo.png"]) expect(validateUpload(svg, name)).toEqual({ ok: false, error: "type_not_allowed" });
    expect(validateUpload(bytes("<!doctype html><script>alert(1)</script>"), "cat.jpg")).toEqual({ ok: false, error: "type_not_allowed" });
    expect(validateUpload(bytes("MZ\x90\x00"), "setup.pdf")).toEqual({ ok: false, error: "type_not_allowed" });
  });

  it("rejects a real image with a dangerous or mismatched extension", () => {
    for (const name of ["shell.php", "page.html", "x.svg", "image.png.exe", "noextension"])
      expect(validateUpload(PNG, name)).toEqual({ ok: false, error: "extension_mismatch" });
  });

  it("caps the size, before and while reading the body", async () => {
    expect(validateUpload(new Uint8Array(), "a.png")).toEqual({ ok: false, error: "empty" });
    expect(validateUpload(new Uint8Array(11), "a.png", 10)).toEqual({ ok: false, error: "too_large" });
    const declaredTooBig = new Request("https://x/upload", { method: "POST", headers: { "Content-Length": String(MAX_UPLOAD_BYTES + 1) }, body: "x" });
    expect(await readUploadBody(declaredTooBig)).toBeNull();
    // A body with no Content-Length (streamed) is cut off at the cap.
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 4; i++) c.enqueue(new Uint8Array(400));
        c.close();
      },
    });
    expect(await readUploadBody(new Request("https://x/upload", { method: "POST", body: stream }), 1000)).toBeNull();
    const ok = await readUploadBody(new Request("https://x/upload", { method: "POST", body: PNG }), 1000);
    expect(ok).toEqual(PNG);
  });

  it("serves downloads as attachments with the sniffed type and a safely encoded filename", () => {
    const h = downloadHeaders("image/png", 'evil".png\r\nSet-Cookie: a=b');
    expect(h["Content-Type"]).toBe("image/png");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toContain("sandbox");
    expect(h["Content-Disposition"].startsWith("attachment;")).toBe(true);
    expect(h["Content-Disposition"]).not.toMatch(/[\r\n]/);
    expect(h["Content-Disposition"].match(/"/g)!.length).toBe(2); // only the two quotes around the fallback name
    expect(downloadHeaders("image/svg+xml", "x.svg")["Content-Type"]).toBe("application/octet-stream");
    expect(contentDisposition("../../résumé (final).pdf")).toBe(`attachment; filename="r_sum_ (final).pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9%20%28final%29.pdf`);
  });

  it("encodes a filename with a lone surrogate instead of throwing (no 500 from a hostile name)", () => {
    expect(contentDisposition("a\uD800.png")).toBe(`attachment; filename="a_.png"; filename*=UTF-8''a%EF%BF%BD.png`);
    expect(contentDisposition("b\uDC00")).toContain("b%EF%BF%BD");
    // A 150-character cut that lands inside a surrogate pair is repaired too.
    expect(() => contentDisposition("x".repeat(149) + "\u{1F600}.png")).not.toThrow();
    expect(contentDisposition("ok\u{1F600}.png")).toContain("ok%F0%9F%98%80.png"); // valid pairs are kept
  });
});
