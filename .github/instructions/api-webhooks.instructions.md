---
applyTo: "**/app/api/**,**/pages/api/**,**/middleware.ts,**/src/index.ts,**/webhooks/**,**/vercel.json,**/wrangler.toml"
---

# API routes, webhooks, forms and crons

Follow `AGENTS.md` section 5 and chapters `docs/05-csrf-and-headers.md`, `docs/07-forms-and-abuse.md`, `docs/08-webhooks.md`.

- Authenticate and authorize on the server; scope every query to the caller's tenant; protect new paths by default.
- State-changing requests need a session and CSRF protection (`examples/worker/src/csrf.ts`).
- Public forms: server-side bot check, rate limits, identical responses for new and existing accounts, size limit before parsing.
- Webhooks: verify the signature on the raw body, 5-minute replay window, idempotent processing, previous secret accepted only during rotation (`examples/worker/src/webhook-verify.ts`).
- Crons fail closed when their secret is not configured (`examples/vercel/lib/cron-auth.ts`).
- Redirect only to relative same-site paths. Security headers on every response.
