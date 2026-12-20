import { randomToken, sha256Hex } from "./crypto";

export const IDLE_MS = 30 * 60 * 1000; // 30 min idle (OWASP: 15-30 min)
export const ABSOLUTE_MS = 8 * 60 * 60 * 1000; // 8 h absolute
const COOKIE = "__Host-sid";

/** __Host- prefix: Secure, Path=/ and no Domain, so subdomains can't set or read it. */
export function sessionCookie(id: string): string {
  return `${COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${ABSOLUTE_MS / 1000}`;
}

export function clearCookie(): string {
  return `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export function readCookie(req: Request): string | null {
  const m = (req.headers.get("Cookie") ?? "").match(/(?:^|;\s*)__Host-sid=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

/** Create a session. Only the SHA-256 of the ID is stored, so a DB leak can't be replayed. */
export async function createSession(db: D1Database, userId: string): Promise<string> {
  const id = randomToken();
  const now = Date.now();
  await db
    .prepare("INSERT INTO sessions (id_hash, user_id, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)")
    .bind(await sha256Hex(id), userId, now)
    .run();
  return id;
}

/** Returns the user ID, or null if missing, idle-expired or past the absolute limit. */
export async function readSession(db: D1Database, req: Request, now = Date.now()): Promise<string | null> {
  const id = readCookie(req);
  if (!id) return null;
  const hash = await sha256Hex(id);
  const row = await db
    .prepare("SELECT user_id, created_at, last_seen_at FROM sessions WHERE id_hash = ?1")
    .bind(hash)
    .first<{ user_id: string; created_at: number; last_seen_at: number }>();
  if (!row) return null;
  if (now - row.last_seen_at > IDLE_MS || now - row.created_at > ABSOLUTE_MS) {
    await db.prepare("DELETE FROM sessions WHERE id_hash = ?1").bind(hash).run();
    return null;
  }
  await db.prepare("UPDATE sessions SET last_seen_at = ?2 WHERE id_hash = ?1").bind(hash, now).run();
  return row.user_id;
}

/** "Sign out everywhere": also call on password reset, lockout and privilege change. */
export async function revokeAllSessions(db: D1Database, userId: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(userId).run();
}
