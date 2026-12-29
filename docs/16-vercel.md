# 16 · Vercel and Next.js

Vercel is where most startups ship their Next.js app: push to GitHub, get a preview per pull request, promote to production. It's excellent, and its defaults are not a security posture. This chapter covers what to set on day one, and the production incidents behind each rule.

Example and tests: [`examples/vercel`](../examples/vercel) (a small app that builds, with config, middleware, a cron route, unit tests for the security logic and browser tests against the production build).

## 1. Headers in config, not in pages

Set security headers once, for every route, in `next.config.ts` (or `vercel.json` for static/SPA projects):

- `Strict-Transport-Security` with `includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, a strict `Referrer-Policy`, a `Permissions-Policy` that turns off camera, microphone and geolocation, `Cross-Origin-Opener-Policy: same-origin`.
- **Clickjacking:** `X-Frame-Options: DENY` plus `frame-ancestors 'none'` (or `'self'` if the app frames its own pages). The threat is concrete: a hostile page overlays your admin and tricks a signed-in user into clicking "delete".
- `poweredByHeader: false`: don't advertise the framework.
- API routes: `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.

## 2. A real Content-Security-Policy

- Generate a **nonce per request in middleware** and use `script-src 'self' 'nonce-…' 'strict-dynamic'`. No `'unsafe-inline'` for scripts. Set the CSP on the **forwarded request** headers too, not only on the response: Next.js reads the nonce for its own framework and page scripts from the request's `Content-Security-Policy` header ([Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy)). Self-hosted `next start` (checked on 16.5.3) also copies the response header onto the request, but that is undocumented, so don't rely on it. A script without the nonce is blocked by `'strict-dynamic'` and the page never hydrates. The trap that does break it: a **statically prerendered** page has no per-request nonce, so render nonce-protected pages dynamically (`export const dynamic = "force-dynamic"` in [`app/layout.tsx`](../examples/vercel/app/layout.tsx)). The [browser tests](../examples/vercel/e2e/app.e2e.ts) run the production build and fail if hydration breaks. The example's `nonceRequestHeaders()` in [`lib/security-headers.ts`](../examples/vercel/lib/security-headers.ts) does both.
- **Name the one database host in `connect-src`** (`https://<project>.supabase.co` and its `wss://` for realtime). An injected script then can't send a session token anywhere else.
- `style-src 'unsafe-inline'` is a common, documented concession (many UI libraries inject styles); scripts are what matter most. Remove it if your stack allows.
- List exact hosts for images (`images.remotePatterns`) and allowed origins for Server Actions (`experimental.serverActions.allowedOrigins`).
- Know the failure mode: if the database host changes and the CSP doesn't, the app goes blank with CSP errors in the console. It looks like an outage, not like auth. Put the host in an env var and the CSP builder in one place.

## 3. Middleware is a gate, not the lock

- **Public paths are an explicit allow-list.** Everything else requires a session.
- Pages without a session redirect to `/login?next=…`; **API routes get a JSON `401`**, never an HTML redirect.
- Validate `next` to prevent open redirects: only same-site relative paths (no `//`, no scheme, no backslashes).
- **Route handlers check the user again** before touching data. Middleware can be skipped by misconfigured matchers, and in 2025 a Next.js bug (CVE-2025-29927) let a crafted `x-middleware-subrequest` header bypass middleware entirely (fixed in 15.2.3, 14.2.25, 13.5.9 and 12.3.5; stay on a patched version). Defence in depth isn't theoretical.
- **Validate `next` by parsing it**, not with string checks: browsers strip tabs and newlines from URLs, so `/\t/evil.com` becomes `//evil.com`. Resolve it with `new URL(next, origin)` and keep it only if the origin is still yours.
- Machine endpoints (cron, webhooks, API keys) are excluded from session auth **because they have their own auth**, which their handlers must enforce.
- Make sure the matcher also covers static HTML you serve from routes, or it silently skips auth.

## 4. Cron jobs

- Vercel Cron calls your route with `Authorization: Bearer $CRON_SECRET`. **Fail closed:** if `CRON_SECRET` is unset or short, reject everything. An unset variable must never mean "open". Compare in constant time. **Fail loudly too:** a missing or too-short secret is a deploy mistake, so answer `500` with the reason and log it (`cronAuthResponse()` in [`lib/cron-auth.ts`](../examples/vercel/lib/cron-auth.ts)); a silent `401` looks exactly like "cron runs and rejects strangers" while no job has run for weeks.
- Mark cron and private routes `dynamic = "force-dynamic"` and `Cache-Control: no-store`. With `cacheComponents: true`, Next.js tells you to [remove the `dynamic` line](https://nextjs.org/docs/app/guides/migrating-to-cache-components). A `GET` handler that reads the request (as an auth check does) or the database still runs per request, but one that reads neither [can be prerendered](https://nextjs.org/docs/app/getting-started/route-handlers). Keep `no-store`.
- Make jobs **idempotent** and short (`maxDuration`).
- **Know when not to use Vercel Cron.** Move a job to a queue or a CI runner (e.g. GitHub Actions, up to 6 hours) when it runs for minutes and hits the function limit, needs repo files that aren't in the serverless bundle, or depends on TypeScript features the function bundler handles differently from your local build. Write jobs as plain importable functions (no `process.exit`, no argv) so any host can run them.
- Delete the secret when you delete the route; stale secrets are inventory you forget to rotate.

## 5. Environment variables and secrets

- **`NEXT_PUBLIC_` means public.** Anything with that prefix is compiled into the browser bundle. Only the project URL and the anon/publishable key belong there. Add a build-time check that fails if a `NEXT_PUBLIC_` name looks like a secret (`SERVICE_ROLE`, `SECRET`, `TOKEN`, `PRIVATE`), and grep the built client bundle for known secret prefixes.
- Mark secrets **Sensitive** in Vercel. Scope variables per environment: previews get test keys and a separate database, never production credentials.
- **Sensitive values can't be read back.** `vercel env pull` returns blanks for them. In a real migration, an app ran on its new host without any secrets for about 25 minutes because the values came from a pull. The rules that came out of it:
  - Never migrate secrets from an export. Take each value from its source of truth (the provider's dashboard or API), pipe it straight into the new secret store without printing it, or rotate it.
  - Require a signed-in test on a test host before switching DNS.
  - If you roll back after rotating, rotate the old host's secrets too.
- Changing an env var requires a redeploy. Values that change often belong in the database or a secret manager, not in project env.
- Keep two stores on purpose: CI secrets are readable only by runners, platform env only by the running app. A sync between them needs a broad token that can rewrite production in every project. For a handful of values a year, don't build it.
- `.vercelignore` so a CLI deploy from a laptop never uploads `.env*`, `*.pem` or `*.key`. `.env.example` is the inventory of every variable.
- **Gate features on configured secrets:** if a required key is missing, hide the feature and log the missing variable by name. A button that silently does nothing is worse than no button.

## 6. Previews and deployment protection

- Turn on **Deployment Protection** for preview deployments (Vercel Authentication at minimum), so `*.vercel.app` preview URLs with real features aren't public. Vercel adds `noindex` to previews, but [not on a custom domain assigned to a branch](https://vercel.com/docs/deployments/environments), so protect `staging.` too.
- Previews use preview-scoped env: separate database, test payment keys, mock email.
- Use **custom domains everywhere**. Hard-coded `*.vercel.app` links and auth redirect URIs tied to the platform domain break the day you change anything, and they leak internal URLs.
- Add every real origin (preview pattern, production, with and without trailing slash where relevant) to your auth provider's redirect allow-list, and check the site URL for typos.

## 7. Regions and runtime

- **Pin functions next to your database** (`"regions": ["fra1"]` for an EU database). Each query from a US function to an EU database adds latency, and keeping processing in the EU simplifies the data-residency story.
- Set `maxDuration` per route instead of one generous global value.
- Turn on **Spend Management** and its option to pause production. A budget on its own only sends alerts ([chapter 32](32-reliability-and-spending-limits.md)).
- Prefer the Node runtime unless you have a concrete reason for Edge (smaller APIs, different crypto and library support).

## 8. Bot protection and the firewall

Vercel's automatic bot mitigation can challenge **legitimate** clients. Load tests need [Enterprise and prior authorisation](https://vercel.com/docs/production-checklist#load-testing); [chapter 31](31-scaling-and-load-testing.md#4-load-testing) has the alternative. After a load test, every request from that machine (API calls and an MCP client included) was challenged for minutes, and headless browsers stayed blocked. Watch for `403` with `x-vercel-mitigated: challenge`, and add firewall bypass rules for machine endpoints (API, webhooks, MCP), which have their own auth. Use the firewall's rate-limit rules for login and signup endpoints.

## 9. Releases and rollback

- Every PR gets a preview; production deploys only from `main` after CI passes (tests, typecheck, CodeQL).
- Know **Instant Rollback** before you need it: it switches production back to the previous deployment in seconds. Write down which deployment is "last known good" after each release.
- Never ship with `typescript.ignoreBuildErrors` or `eslint.ignoreDuringBuilds` turned on to make a build pass.

## 10. Leaving (or consolidating) cleanly

1. Inventory each project: what runs there, who uses it, which platform features it depends on (Blob, KV, Postgres, image optimization, `@vercel/*` packages).
2. Compare signed-in responses byte for byte between old and new hosts; explain every difference.
3. Update auth redirect allow-lists and the site URL **before** cutover.
4. Leave a temporary `307` redirect on the old project, write down the DNS rollback, and **pause** projects first (reversible) before deleting them. Remove dangling CNAMEs, or someone else can claim your subdomain.

## In this repo

- [`scripts/check-client-bundle.mjs`](../examples/vercel/scripts/check-client-bundle.mjs): scans built client files for secrets. It decodes every JWT and flags any with the `service_role` claim (anon keys pass), plus `sb_secret_`, Stripe secret keys, `whsec_` secrets, private keys, AWS, GitHub and Slack tokens, and `NAME_SECRET=value` style assignments. Hits print as `file:line` with the value masked. Run it right after every build: `next build && npm run check:bundle` (it scans `.next/static`). It exits 2 if there is nothing to scan, so a missing build can't pass by accident. Tests: [`test/bundle-check.test.ts`](../examples/vercel/test/bundle-check.test.ts). The example has no real build, so CI runs it against the source folders instead.
- [`lib/env.ts`](../examples/vercel/lib/env.ts): the build-time check that no `NEXT_PUBLIC_` name looks like a secret.
- Rotating `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`: [operations](operations.md#1-key-and-secret-inventory).

## Checklist

- [ ] Headers in config for every route; `poweredByHeader: false`
- [ ] Nonce-based CSP, exact `connect-src`, image and Server Action origins pinned
- [ ] Middleware allow-list + re-check in every handler; JSON 401 for APIs; safe `next`
- [ ] Cron routes fail closed on a missing secret; idempotent; long jobs elsewhere
- [ ] No secrets in `NEXT_PUBLIC_`; Sensitive vars; per-environment scoping; `.vercelignore`
- [ ] Previews protected and isolated; custom domains; redirect allow-lists correct
- [ ] Functions pinned to the database region
- [ ] Firewall bypass for machine endpoints; rate limits on auth routes
- [ ] Instant Rollback understood; never ignore build errors

---

[← Supabase and Postgres](15-supabase.md) · [Contents](../README.md#contents) · [Privacy policy and terms →](17-privacy-policy-and-terms.md)
