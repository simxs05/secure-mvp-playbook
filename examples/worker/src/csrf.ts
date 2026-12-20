import { timingSafeEqual } from "./crypto";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Layered CSRF check for state-changing requests:
 * 1) Fetch Metadata (Sec-Fetch-Site), 2) Origin fallback, 3) synchronizer token.
 * SameSite=Strict on the session cookie is the extra layer.
 */
export function checkCsrf(req: Request, expectedOrigin: string, sessionToken: string | null): boolean {
  if (SAFE.has(req.method)) return true;

  const site = req.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin" && site !== "none") return false;

  const origin = req.headers.get("Origin");
  if (!site && origin !== expectedOrigin) return false;

  const token = req.headers.get("X-CSRF-Token");
  return !!sessionToken && !!token && timingSafeEqual(token, sessionToken);
}
