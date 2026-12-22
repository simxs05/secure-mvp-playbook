/**
 * Honeytokens and canaries (chapter 22).
 *
 * Two kinds of tripwire that real users never touch:
 *  - decoy paths that scanners and intruders try (/.env, /wp-admin, a fake backup file), and
 *  - a decoy API key (CANARY_API_KEY) planted where only someone who got inside would find it
 *    (an old config file, a password manager note, a fake .env in a private repo).
 * A hit is written to the tamper-evident audit log, raises an alert (observability.ts, with a cooldown)
 * and is answered with the same boring 404 as any unknown path, so the visitor learns nothing.
 */
import { appendAudit } from "./audit-log";
import { keyedHash, timingSafeEqual } from "./crypto";
import type { Env } from "./env";
import { json } from "./headers";
import { alert } from "./observability";
import { rateLimit } from "./rate-limit";

const DECOY_PATHS = new Set([
  "/.env",
  "/.env.local",
  "/.env.production",
  "/.git/config",
  "/wp-admin",
  "/wp-login.php",
  "/admin/backup.sql",
  "/backup.zip",
  "/api/internal/export",
]);

/** Canary-key hits written to the audit log per day. Past it the alert still fires; the rows stop. */
export const CANARY_DAILY_CAP = 1000;

export function isHoneypotPath(pathname: string): boolean {
  const p = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  return DECOY_PATHS.has(p) || p.startsWith("/wp-admin/");
}

/** True if the value is the planted decoy key. Constant-time, and false when no canary is configured. */
export function isCanaryKey(env: Env, value: string | null | undefined): boolean {
  if (!env.CANARY_API_KEY || !value) return false;
  return timingSafeEqual(value, env.CANARY_API_KEY);
}

/** Reads a key from `Authorization: Bearer ...` or `X-Api-Key`. */
export function presentedKey(req: Request): string | null {
  const auth = req.headers.get("Authorization") ?? "";
  const m = auth.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : req.headers.get("X-Api-Key");
}

/**
 * Records the hit and returns a 404 identical to the router's normal one.
 * Scanners hit decoy paths thousands of times a day, so writes are capped per IP and per day:
 * the alert is the first hit, not the ten-thousandth.
 */
export async function handleHoneypot(env: Env, req: Request, kind: "path" | "canary_key" = "path"): Promise<Response> {
  const url = new URL(req.url);
  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  const ipHash = await keyedHash(env.IP_HASH_KEY, ip);
  // A canary key hit is always serious, so it always raises the alert (which has its own cooldown) and gets a
  // higher cap; path hits are noisy, so they are capped harder. Both caps exist so a script replaying the
  // key or a path millions of times can't grow the audit log (which is never pruned) without bound.
  const perIp = await rateLimit(env.DB, `honey:${ipHash ?? "nokey"}`, 3, 3600);
  const global = await rateLimit(env.DB, kind === "canary_key" ? "honey:canary" : "honey:all", kind === "canary_key" ? CANARY_DAILY_CAP : 500, 86_400);
  if (kind === "canary_key" && !global.allowed) {
    await alert(env, "canary_key", { method: req.method, path: url.pathname.slice(0, 200) });
  } else if (kind === "canary_key" || (perIp.allowed && global.allowed)) {
    await appendAudit(env, {
      actor: "anonymous",
      action: "honeypot.hit",
      // Path only: query strings can carry tokens or personal data.
      detail: { kind, method: req.method, path: url.pathname.slice(0, 200), ua: (req.headers.get("User-Agent") ?? "").slice(0, 200) },
      ipHash,
    });
    // Path and method only: no query string, no IP, no user agent in the alert.
    await alert(env, kind === "canary_key" ? "canary_key" : "honeypot", { method: req.method, path: url.pathname.slice(0, 200) });
  }
  return json({ error: "not_found" }, 404);
}
