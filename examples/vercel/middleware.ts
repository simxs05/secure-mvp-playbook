// Next.js middleware (named proxy.ts on Next 16+). Kept framework-light so the logic is unit-tested in lib/.
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp } from "./lib/security-headers";
import { classify, unauthenticatedResponse } from "./lib/route-policy";

export function middleware(req: NextRequest) {
  const { pathname, origin } = req.nextUrl;
  const decision = classify(pathname);

  // Session check here is a first gate only; route handlers check the user AGAIN before touching data.
  if (decision === "needs-session" && !req.cookies.get("__Host-session")) {
    return unauthenticatedResponse(pathname, origin);
  }

  const nonce = btoa(crypto.randomUUID());
  const res = NextResponse.next({ request: { headers: new Headers({ ...Object.fromEntries(req.headers), "x-nonce": nonce }) } });
  res.headers.set("Content-Security-Policy", buildCsp(nonce, process.env.DB_HOST ?? "db.example.com"));
  return res;
}

export const config = {
  // Run on everything except static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
