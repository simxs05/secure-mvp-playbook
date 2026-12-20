/**
 * Middleware routing policy. Public paths are an explicit allow-list; everything else needs a session.
 * Machine endpoints (cron, webhooks, API keys) skip session auth because they have their OWN auth,
 * which the route handler must check.
 */
const PUBLIC = [/^\/$/, /^\/login$/, /^\/privacy$/, /^\/_next\//, /^\/favicon\.ico$/];
const MACHINE = [/^\/api\/cron\//, /^\/api\/webhooks\//, /^\/api\/v1\//];

export type RouteDecision = "public" | "machine" | "needs-session";

export function classify(pathname: string): RouteDecision {
  if (MACHINE.some((r) => r.test(pathname))) return "machine";
  if (PUBLIC.some((r) => r.test(pathname))) return "public";
  return "needs-session";
}

/** Pages redirect to login; API routes get JSON 401. Never redirect an API call to an HTML page. */
export function unauthenticatedResponse(pathname: string, origin: string): Response {
  if (pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  const next = encodeURIComponent(pathname);
  return Response.redirect(`${origin}/login?next=${next}`, 307);
}

/** Open-redirect guard for `?next=`: only same-site relative paths. */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  return next;
}
