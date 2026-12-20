# Example Worker

A complete, minimal Cloudflare Worker that wires the playbook together, tested in the real Workers runtime against a real (local) D1 database.

## Endpoints

| Route | What it shows |
|---|---|
| `POST /api/subscribe` | Body limits, honeypot, server-side bot check, rate limits per IP and per email, double opt-in, no enumeration |
| `GET /api/confirm?token=` | Hashed, expiring, single-use token consumed atomically |
| `POST /api/admin/magic-link` | Passwordless sign-in, same answer for unknown emails |
| `GET /api/admin/verify?token=` | Single-use link → `__Host-` session cookie + per-session CSRF token |
| `POST /api/admin/export` | Session + layered CSRF, written to the append-only audit log |
| `POST /api/admin/logout-all` | Sign out everywhere |
| `POST /api/webhooks/email` | HMAC on the raw body, replay window, idempotent by event ID |

Every response carries security headers, errors never leak internals, and the app runs in **mock mode** by default: no email leaves the Worker (messages go to an `outbox` table), and mock mode refuses to run unless explicitly allowed, so it can't be shipped to production by accident.

## Modules

| File | What it does | Chapter |
|---|---|---|
| [`src/session.ts`](src/session.ts) | Opaque sessions stored as hashes, `__Host-` cookie, idle + absolute timeout, sign out everywhere | [04](../../docs/04-sessions-and-login.md) |
| [`src/csrf.ts`](src/csrf.ts) | Fetch Metadata, Origin fallback, constant-time token check | [05](../../docs/05-csrf-and-headers.md) |
| [`src/headers.ts`](src/headers.ts) | Security headers on every API response | [05](../../docs/05-csrf-and-headers.md) |
| [`src/webhook-verify.ts`](src/webhook-verify.ts) | Standard Webhooks / Svix HMAC with replay window and key rotation | [08](../../docs/08-webhooks.md) |
| [`src/turnstile.ts`](src/turnstile.ts) | Server-side bot check | [07](../../docs/07-forms-and-abuse.md) |
| [`src/rate-limit.ts`](src/rate-limit.ts) | Atomic fixed-window rate limit in D1 | [07](../../docs/07-forms-and-abuse.md) |
| [`src/cost-cap.ts`](src/cost-cap.ts) | Daily budget checked before paid calls, fails closed | [02](../../docs/02-scope-and-stack.md) |
| [`src/email.ts`](src/email.ts) | Mock outbox vs. live send-only key | [02](../../docs/02-scope-and-stack.md) |
| [`migrations/`](migrations) | Schema: sessions, tokens, rate limits, spend, audit log, webhook events | [12](../../docs/12-shipping-safely.md) |

## Run it

```bash
npm install
npm test            # 30 tests: unit + integration in the Workers runtime with D1
npm run typecheck
npx wrangler d1 migrations apply secure-mvp-example --local
npx wrangler dev    # http://localhost:8787, mock mode
```

Try it:

```bash
curl -s localhost:8787/api/subscribe -H 'content-type: application/json' \
  -d '{"email":"you@example.com","turnstile":"mock-pass"}'
# then read the confirmation link from the local outbox:
npx wrangler d1 execute secure-mvp-example --local --command "SELECT body FROM outbox"
```

## Going live

Set `MODE = "live"`, remove `ALLOW_MOCK`, create a real D1 database and put the secrets in the secret store:

```bash
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put EMAIL_SEND_KEY
npx wrangler secret put WEBHOOK_SECRET
```
