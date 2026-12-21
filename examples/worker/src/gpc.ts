/**
 * Global Privacy Control (chapter 22).
 *
 * Browsers and extensions with GPC turned on send `Sec-GPC: 1` on every request. Several US state laws
 * (California, Colorado, Connecticut, Texas and others) treat it as a valid opt-out of sale/sharing and
 * targeted advertising. Under GDPR it isn't named, but honouring it costs nothing.
 *
 * This Worker sets no analytics or marketing cookies, so the helper below is the pattern to copy:
 * every response that may set cookies goes through it, and when GPC is on, only strictly necessary
 * cookies survive.
 */

/** Cookies the app can't work without. Everything else counts as optional and is dropped under GPC. */
export const NECESSARY_COOKIES = new Set(["__Host-sid"]);

export function gpcOptOut(req: Request): boolean {
  return req.headers.get("Sec-GPC")?.trim() === "1";
}

export function applyPrivacySignals(req: Request, res: Response): Response {
  if (!gpcOptOut(req)) return res;
  const headers = new Headers(res.headers);
  const cookies = res.headers.getSetCookie();
  headers.delete("Set-Cookie");
  for (const c of cookies) {
    const name = c.split("=", 1)[0].trim();
    if (NECESSARY_COOKIES.has(name)) headers.append("Set-Cookie", c);
  }
  headers.set("X-Privacy", "gpc-honored");
  // The response differs by this header, so caches must keep the two versions apart.
  headers.append("Vary", "Sec-GPC");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
