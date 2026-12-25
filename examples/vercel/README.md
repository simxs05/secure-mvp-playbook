# Vercel / Next.js example

The security-critical pieces of a Next.js app on Vercel, with the logic pulled into small, unit-tested modules. See [chapter 16](../../docs/16-vercel.md).

| File | What it shows |
|---|---|
| [`next.config.ts`](next.config.ts) | Headers for every route, `poweredByHeader: false`, pinned image hosts and Server Action origins, never ignoring build errors |
| [`middleware.ts`](middleware.ts) | Allow-list routing, JSON 401 for APIs, per-request CSP nonce |
| [`lib/security-headers.ts`](lib/security-headers.ts) | Baseline headers and a CSP whose `connect-src` names the one database host |
| [`lib/route-policy.ts`](lib/route-policy.ts) | Public / machine / protected classification and an open-redirect guard for `?next=` |
| [`lib/cron-auth.ts`](lib/cron-auth.ts) | Cron auth that fails closed and compares in constant time |
| [`lib/env.ts`](lib/env.ts) | No secrets via `NEXT_PUBLIC_`, loud failures on missing vars, feature gating |
| [`app/api/cron/cleanup/route.ts`](app/api/cron/cleanup/route.ts) | A protected, uncached, idempotent cron route |
| [`app/`](app) | A minimal app, rendered per request so every script gets the nonce |
| [`e2e/app.e2e.ts`](e2e/app.e2e.ts) | Browser tests: the page hydrates under the strict CSP, an injected script does not run |
| [`vercel.json`](vercel.json) · [`.vercelignore`](.vercelignore) · [`.env.example`](.env.example) | Region pinned to the database, cron schedule, per-route duration, nothing sensitive uploaded |

```bash
npm ci --ignore-scripts
npm test                # 23 unit tests
npm run build && npm run check:bundle   # scans the real client bundle
npx playwright install chromium
npm run test:e2e        # 7 browser tests against the production build
```
