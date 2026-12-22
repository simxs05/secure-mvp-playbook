/** Security headers applied to every route from next.config.ts (not page by page). */
export const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Clickjacking: a hostile page could overlay the app and trick a signed-in admin into a destructive click.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/**
 * Per-request CSP with a nonce (set in middleware). `connect-src` names the ONE database host,
 * so an injected script can't ship a session token anywhere else.
 */
export function buildCsp(nonce: string, dbHost: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' https://${dbHost} wss://${dbHost}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

/**
 * The headers middleware forwards to the rest of the request (NextResponse.next({ request: { headers } })).
 * Next.js reads the nonce for its own <script> tags from the REQUEST's Content-Security-Policy header
 * (nextjs.org/docs/app/guides/content-security-policy, "How nonces work"): it parses the 'nonce-...' value
 * during rendering. Forwarding only x-nonce leaves Next's framework and page scripts without a nonce, and
 * with 'strict-dynamic' the browser then blocks them: the page never hydrates. So both are set, from the
 * same nonce as the response header. A client-sent Content-Security-Policy or x-nonce is overwritten.
 */
export function nonceRequestHeaders(incoming: Headers, nonce: string, csp: string): Headers {
  const headers = new Headers(incoming);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  return headers;
}
