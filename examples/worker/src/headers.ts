/** Security headers for API responses (static assets use templates/_headers). */
export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cache-Control": "no-store",
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...extra },
  });
}

/** Small HTML pages (email-link interstitials). Forms may only post back to this origin. */
export function html(body: string, status = 200): Response {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">${body}`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...SECURITY_HEADERS,
      "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

/**
 * Adds CSP violation reporting to an HTML response (chapter 22). Both mechanisms are sent:
 * `report-to` with the Reporting-Endpoints header. The older `report-uri` is deprecated (and flagged by
 * ZAP), so it is left out; browsers without Reporting API support simply don't report. Reports go to POST /csp-report.
 */
export function withCspReporting(res: Response, origin: string): Response {
  const csp = res.headers.get("Content-Security-Policy");
  if (!csp) return res;
  const headers = new Headers(res.headers);
  headers.set("Content-Security-Policy", `${csp}; report-to csp-endpoint`);
  headers.set("Reporting-Endpoints", `csp-endpoint="${origin}/csp-report"`);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
