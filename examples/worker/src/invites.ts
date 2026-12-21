/**
 * Team invites (docs/feature-threats/team-invites.md).
 *
 * An invite is a capability: whoever holds the link can join a tenant. So the token is
 *  - random (256 bits) and stored only as a SHA-256 hash,
 *  - bound to one email address and one tenant,
 *  - single use (claimed atomically), expiring, and revocable,
 *  - accepted only by a signed-in user whose verified email matches the invited one, and
 *  - never worth more than the inviter: the role can't exceed the inviter's role, checked when the
 *    invite is created AND again when it is accepted (the inviter may have been demoted or removed since).
 * A wrong user, an expired invite or a used invite all get the same answer and do not burn the token.
 */
import { appendAudit } from "./audit-log";
import { randomToken, sha256Hex } from "./crypto";
import type { Env } from "./env";

export type Role = "member" | "admin" | "owner";
export const ROLE_RANK: Record<Role, number> = { member: 1, admin: 2, owner: 3 };
export const INVITE_TTL_MS = 72 * 60 * 60 * 1000;
/** Roles below this can't invite anyone. */
const MIN_INVITER_RANK = ROLE_RANK.admin;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[a-z]{2,24}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;
/** The same ranking in SQL, so the accept-time check runs inside the atomic claim. */
const rankSql = (col: string) => `CASE ${col} WHEN 'owner' THEN 3 WHEN 'admin' THEN 2 WHEN 'member' THEN 1 ELSE 0 END`;

const isRole = (r: unknown): r is Role => typeof r === "string" && Object.hasOwn(ROLE_RANK, r);

export type InviteError = "invalid_email" | "invalid_role" | "forbidden" | "role_too_high";

async function roleOf(db: D1Database, tenantId: string, userId: string): Promise<Role | null> {
  const row = await db.prepare("SELECT role FROM memberships WHERE tenant_id = ?1 AND user_id = ?2").bind(tenantId, userId).first<{ role: Role }>();
  return row?.role ?? null;
}

/**
 * Creates an invite and returns the raw token once, for the email link. Only its hash is stored.
 * An earlier pending invite for the same tenant and email is revoked, so only the newest link works.
 */
export async function createInvite(
  env: Env,
  input: { tenantId: string; inviterId: string; email: string; role: Role },
  now = Date.now(),
): Promise<{ ok: true; id: string; token: string } | { ok: false; error: InviteError }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "invalid_email" };
  if (!isRole(input.role)) return { ok: false, error: "invalid_role" };
  const inviterRole = await roleOf(env.DB, input.tenantId, input.inviterId);
  if (!inviterRole || ROLE_RANK[inviterRole] < MIN_INVITER_RANK) return { ok: false, error: "forbidden" };
  if (ROLE_RANK[input.role] > ROLE_RANK[inviterRole]) return { ok: false, error: "role_too_high" };

  const id = "inv_" + randomToken(12);
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare("UPDATE invites SET revoked_at = ?3 WHERE tenant_id = ?1 AND email = ?2 AND accepted_at IS NULL AND revoked_at IS NULL").bind(
      input.tenantId,
      email,
      now,
    ),
    env.DB.prepare(
      "INSERT INTO invites (id, token_hash, tenant_id, email, role, invited_by, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    ).bind(id, await sha256Hex(token), input.tenantId, email, input.role, input.inviterId, now, now + INVITE_TTL_MS),
  ]);
  await appendAudit(env, { actor: input.inviterId, action: "invite.created", target: id, detail: { tenant: input.tenantId, role: input.role } });
  return { ok: true, id, token };
}

/**
 * Accepts an invite for the signed-in user. `user.email` must come from your session (a verified address),
 * never from the request body. Claim and membership insert run in one transaction.
 */
export async function acceptInvite(
  env: Env,
  token: string,
  user: { id: string; email: string },
  now = Date.now(),
): Promise<{ ok: true; tenantId: string; role: Role } | { ok: false; error: "invalid_invite" }> {
  if (!TOKEN_RE.test(token)) return { ok: false, error: "invalid_invite" };
  const hash = await sha256Hex(token);
  const email = user.email.trim().toLowerCase();
  const [claim] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE invites SET accepted_at = ?2, accepted_by = ?3
       WHERE token_hash = ?1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?2 AND email = ?4
         AND EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = invites.tenant_id AND m.user_id = invites.invited_by
                     AND ${rankSql("m.role")} >= ${MIN_INVITER_RANK} AND ${rankSql("m.role")} >= ${rankSql("invites.role")})
       RETURNING tenant_id, role`,
    ).bind(hash, now, user.id, email),
    // Runs only if the claim above succeeded (it selects the row the claim just wrote). An existing
    // membership is left as it is: an invite never changes the role of someone already in the tenant.
    env.DB.prepare(
      `INSERT INTO memberships (tenant_id, user_id, role, created_at)
       SELECT tenant_id, accepted_by, role, accepted_at FROM invites WHERE token_hash = ?1 AND accepted_by = ?2 AND accepted_at = ?3
       ON CONFLICT (tenant_id, user_id) DO NOTHING`,
    ).bind(hash, user.id, now),
  ]);
  const row = (claim.results as { tenant_id: string; role: Role }[])[0];
  if (!row) return { ok: false, error: "invalid_invite" };
  await appendAudit(env, { actor: user.id, action: "invite.accepted", target: row.tenant_id, detail: { role: row.role } });
  return { ok: true, tenantId: row.tenant_id, role: row.role };
}

/** Revokes a pending invite. Scoped to the tenant, so one tenant's admin can't revoke another tenant's invites. */
export async function revokeInvite(env: Env, tenantId: string, inviteId: string, actorId: string, now = Date.now()): Promise<boolean> {
  const actorRole = await roleOf(env.DB, tenantId, actorId);
  if (!actorRole || ROLE_RANK[actorRole] < MIN_INVITER_RANK) return false;
  const res = await env.DB.prepare("UPDATE invites SET revoked_at = ?3 WHERE id = ?1 AND tenant_id = ?2 AND accepted_at IS NULL AND revoked_at IS NULL")
    .bind(inviteId, tenantId, now)
    .run();
  if (!res.meta.changes) return false;
  await appendAudit(env, { actor: actorId, action: "invite.revoked", target: inviteId });
  return true;
}
