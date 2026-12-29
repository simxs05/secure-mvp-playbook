// Next.js middleware (named proxy.ts on Next 16+). Kept framework-light so the logic is unit-tested in lib/.
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, nonceRequestHeaders } from "./lib/security-headers";
import { classify, unauthenticatedResponse } from "./lib/route-policy";

export function middleware(req: NextRequest) {
  const { pathname, origin } = req.nextUrl;
  const decision = classify(pathname);

  // This only checks that a cookie is PRESENT, not that it is valid: any made-up value passes. Every route
  // handler must look up the session (by the hash of its token) and check the user before touching data.
  if (decision === "needs-session" && !req.cookies.get("__Host-session")) {
    return unauthenticatedResponse(pathname, origin);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, process.env.DB_HOST ?? "db.example.com");
  // The CSP goes on the forwarded REQUEST too: that is where Next.js reads the nonce for its own scripts.
  const res = NextResponse.next({ request: { headers: nonceRequestHeaders(req.headers, nonce, csp) } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  // Run on everything except static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
