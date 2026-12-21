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

/**
 * Sent with every sign-out (ASVS 5.0 14.3.1): the browser drops this origin's cookies, storage and cache,
 * so cached pages and anything the front end kept in localStorage or IndexedDB go too. Browsers honour it
 * only over HTTPS. The front end should still clear its own state, in case the request never arrives.
 */
export const CLEAR_SITE_DATA = '"cache", "cookies", "storage"';

/** Headers for a sign-out response: expire the cookie and clear site data. */
export function signOutHeaders(): Record<string, string> {
  return { "Set-Cookie": clearCookie(), "Clear-Site-Data": CLEAR_SITE_DATA };
}

export function readCookie(req: Request): string | null {
  const m = (req.headers.get("Cookie") ?? "").match(/(?:^|;\s*)__Host-sid=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

export interface Session {
  userId: string;
  csrf: string;
}

/**
 * Create a session. Only the SHA-256 of the ID is stored, so a DB leak can't be replayed.
 * Each session gets its own CSRF token (synchronizer token pattern).
 */
export async function createSession(db: D1Database, userId: string, now = Date.now()): Promise<{ id: string; csrf: string }> {
  const id = randomToken();
  const csrf = randomToken();
  await db
    .prepare("INSERT INTO sessions (id_hash, user_id, csrf_token, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?4)")
    .bind(await sha256Hex(id), userId, csrf, now)
    .run();
  return { id, csrf };
}

/** Returns the session, or null if missing, idle-expired or past the absolute limit. */
export async function readSession(db: D1Database, req: Request, now = Date.now()): Promise<Session | null> {
  const id = readCookie(req);
  if (!id) return null;
  const hash = await sha256Hex(id);
  const row = await db
    .prepare("SELECT user_id, csrf_token, created_at, last_seen_at FROM sessions WHERE id_hash = ?1")
    .bind(hash)
    .first<{ user_id: string; csrf_token: string; created_at: number; last_seen_at: number }>();
  if (!row) return null;
  if (now - row.last_seen_at > IDLE_MS || now - row.created_at > ABSOLUTE_MS) {
    await db.prepare("DELETE FROM sessions WHERE id_hash = ?1").bind(hash).run();
    return null;
  }
  await db.prepare("UPDATE sessions SET last_seen_at = ?2 WHERE id_hash = ?1").bind(hash, now).run();
  return { userId: row.user_id, csrf: row.csrf_token };
}

/** Ends only the session that made the request. */
export async function revokeSession(db: D1Database, req: Request): Promise<void> {
  const id = readCookie(req);
  if (id) await db.prepare("DELETE FROM sessions WHERE id_hash = ?1").bind(await sha256Hex(id)).run();
}

/** "Sign out everywhere": also call on password reset, lockout and privilege change. */
export async function revokeAllSessions(db: D1Database, userId: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(userId).run();
}
