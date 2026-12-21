# Example Worker

A complete, minimal Cloudflare Worker that wires the playbook together, tested in the real Workers runtime against a real (local) D1 database.

## Endpoints

| Route | What it shows |
|---|---|
| `POST /api/subscribe` | Body limits, honeypot, server-side bot check, rate limits per IP and per email, double opt-in, no enumeration |
| `GET /api/confirm?token=` | Hashed, expiring, single-use token consumed atomically |
| `POST /api/admin/magic-link` | Passwordless sign-in, same answer for unknown emails; a new link revokes the admin's older unused ones |
| `GET /api/admin/verify?token=` | Single-use link → `__Host-` session cookie + per-session CSRF token |
| `POST /api/admin/export` | Session + layered CSRF, written to the append-only audit log |
| `POST /api/admin/logout` | Sign out this session, with `Clear-Site-Data` |
| `POST /api/admin/logout-all` | Sign out everywhere, with `Clear-Site-Data` |
| `POST /api/webhooks/email` | HMAC on the raw body, replay window, idempotent by event ID |
| `POST /csp-report` | CSP violation reports (both formats): 8 KB limit, trimmed to directive, origin and path, daily cap |
| Decoy paths (`/.env`, `/wp-admin`, ...) and the canary API key | Same 404 as any unknown path, logged to the hash-chained audit log with a keyed hash of the IP |

Every response carries security headers, HTML pages report CSP violations and honour Global Privacy Control, errors never leak internals, and the app runs in **mock mode** by default: no email leaves the Worker (messages go to an `outbox` table), and mock mode refuses to run unless explicitly allowed, so it can't be shipped to production by accident.

## Modules

| File | What it does | Chapter |
|---|---|---|
| [`src/session.ts`](src/session.ts) | Opaque sessions stored as hashes, `__Host-` cookie, idle + absolute timeout, sign out (one or everywhere) with `Clear-Site-Data` | [04](../../docs/04-sessions-and-login.md) |
| [`src/csrf.ts`](src/csrf.ts) | Fetch Metadata, Origin fallback, constant-time token check | [05](../../docs/05-csrf-and-headers.md) |
| [`src/headers.ts`](src/headers.ts) | Security headers on every API response | [05](../../docs/05-csrf-and-headers.md) |
| [`src/webhook-verify.ts`](src/webhook-verify.ts) | Standard Webhooks / Svix HMAC with replay window and key rotation | [08](../../docs/08-webhooks.md) |
| [`src/turnstile.ts`](src/turnstile.ts) | Server-side bot check | [07](../../docs/07-forms-and-abuse.md) |
| [`src/rate-limit.ts`](src/rate-limit.ts) | Atomic fixed-window rate limit in D1 | [07](../../docs/07-forms-and-abuse.md) |
| [`src/cost-cap.ts`](src/cost-cap.ts) | Daily budget checked before paid calls, fails closed | [02](../../docs/02-scope-and-stack.md) |
| [`src/email.ts`](src/email.ts) | Mock outbox vs. live send-only key | [02](../../docs/02-scope-and-stack.md) |
| [`src/crypto-shred.ts`](src/crypto-shred.ts) | Per-user data keys wrapped with a master key; erase a user by deleting one key | [22](../../docs/22-advanced-techniques.md) |
| [`src/audit-log.ts`](src/audit-log.ts) | Hash-chained audit log, race-safe appends, chain verification | [22](../../docs/22-advanced-techniques.md) |
| [`src/honeytoken.ts`](src/honeytoken.ts) | Decoy paths and a canary API key that raise an alert | [22](../../docs/22-advanced-techniques.md) |
| [`src/gpc.ts`](src/gpc.ts) | Global Privacy Control: drop optional cookies when `Sec-GPC: 1` | [22](../../docs/22-advanced-techniques.md) |
| [`src/csp-report.ts`](src/csp-report.ts) | Size-limited, trimmed, capped CSP report endpoint | [22](../../docs/22-advanced-techniques.md) |
| [`src/invites.ts`](src/invites.ts) | Team invites: hashed, single-use, expiring tokens bound to one email and tenant; role never above the inviter's, re-checked on accept | [Team invites](../../docs/feature-threats/team-invites.md) |
| [`src/api-keys.ts`](src/api-keys.ts) | API keys: public prefix + hashed secret, shown once, scoped, tenant-bound, revocable, expiring, last-used tracking | [API keys](../../docs/feature-threats/api-keys.md) |
| [`src/upload.ts`](src/upload.ts) | Upload checks: magic-byte allowlist (no SVG or HTML), extension match, streamed size cap, random storage key, attachment download headers | [File uploads](../../docs/feature-threats/file-uploads.md) |
| [`migrations/`](migrations) | Schema: sessions, tokens, rate limits, spend, audit log (hash chain in `0002`), webhook events, user keys, CSP reports, memberships, invites and API keys (`0004`) | [12](../../docs/12-shipping-safely.md) |

## Run it

```bash
npm install
npm test            # 118 tests: unit + integration in the Workers runtime with D1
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
openssl rand -base64 32 | npx wrangler secret put DATA_KEK     # crypto-shredding master key
openssl rand -base64 32 | npx wrangler secret put IP_HASH_KEY  # keyed hashes of IPs in the audit log
npx wrangler secret put CANARY_API_KEY                          # the decoy key you plant somewhere
```

Back up `DATA_KEK` the way chapter 11 describes for backup keys: without it, every encrypted field is lost.
