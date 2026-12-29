# Example Worker

A complete, minimal Cloudflare Worker that wires the playbook together, tested in the real Workers runtime against a real (local) D1 database.

## Endpoints

| Route | What it shows |
|---|---|
| `POST /api/subscribe` | Body limits counted while streaming (413), text fields must be strings (400, never 500), honeypot, server-side bot check, rate limits per IP (IPv6 `/64`) and per inbox (`+tag` removed), double opt-in, no enumeration |
| `GET /api/confirm?token=` | Hashed, expiring, single-use token consumed atomically |
| `POST /api/admin/magic-link` | Passwordless sign-in, same answer for unknown emails; a new link revokes the admin's older unused ones |
| `GET /api/admin/verify?token=` | Single-use link → `__Host-` session cookie + per-session CSRF token |
| `POST /api/admin/export` | Session + layered CSRF, written to the append-only audit log |
| `POST /api/admin/logout` | Sign out this session, with `Clear-Site-Data` |
| `POST /api/admin/logout-all` | Sign out everywhere, with `Clear-Site-Data` |
| `POST /api/webhooks/email` | Body capped at 256 KB while streaming, HMAC on the raw body, replay window, idempotent by event ID |
| `POST /csp-report` | CSP violation reports (both formats): 8 KB limit, trimmed to directive, origin and path, daily cap |
| Decoy paths (`/.env`, `/wp-admin`, ...) and the canary API key | Same 404 as any unknown path, logged to the hash-chained audit log with a keyed hash of the IP |

Every response carries security headers, HTML pages report CSP violations and honour Global Privacy Control, errors never leak internals, and the app runs in **mock mode** by default: no email leaves the Worker (messages go to an `outbox` table), and mock mode refuses to run unless explicitly allowed (only in the git-ignored `.dev.vars`; the committed `wrangler.toml` is production-shaped and fails closed), so it can't be shipped to production by accident.

## Modules

| File | What it does | Chapter |
|---|---|---|
| [`src/session.ts`](src/session.ts) | Opaque sessions stored as hashes, `__Host-` cookie, idle + absolute timeout, sign out (one or everywhere) with `Clear-Site-Data` | [04](../../docs/04-sessions-and-login.md) |
| [`src/csrf.ts`](src/csrf.ts) | Fetch Metadata, Origin fallback, constant-time token check | [05](../../docs/05-csrf-and-headers.md) |
| [`src/headers.ts`](src/headers.ts) | Security headers on every API response | [05](../../docs/05-csrf-and-headers.md) |
| [`src/webhook-verify.ts`](src/webhook-verify.ts) | Standard Webhooks / Svix HMAC with replay window and key rotation | [08](../../docs/08-webhooks.md) |
| [`src/turnstile.ts`](src/turnstile.ts) | Server-side bot check | [07](../../docs/07-forms-and-abuse.md) |
| [`src/body.ts`](src/body.ts) | Size-capped body reading: counts bytes while streaming and cancels past the cap, so a chunked body without `Content-Length` can't be buffered whole | [07](../../docs/07-forms-and-abuse.md) |
| [`src/rate-limit.ts`](src/rate-limit.ts) | Atomic fixed-window rate limit in D1; old windows purged by age; `ipBucket` (IPv6 `/64`) and `emailBucket` (no `+tag`) keys | [07](../../docs/07-forms-and-abuse.md) |
| [`src/cost-cap.ts`](src/cost-cap.ts) | Daily budget checked before paid calls, fails closed | [02](../../docs/02-scope-and-stack.md) |
| [`src/jobs.ts`](src/jobs.ts) | Background jobs: atomic claim, lease, fencing token, dead letters, sweep. Not wired to a queue here | [31](../../docs/31-scaling-and-load-testing.md) |
| [`src/provider-call.ts`](src/provider-call.ts) | Outbound calls: timeout, deadline, jitter, `Retry-After`, no retry on a spending limit | [32](../../docs/32-reliability-and-spending-limits.md) |
| [`src/shared-cache.ts`](src/shared-cache.ts) | Per-tenant cache where one request rebuilds and the rest get the old value | [30](../../docs/30-performance-and-caching.md) |
| [`src/billing.ts`](src/billing.ts) | Subscription sync that ignores stale fetches, and one function that decides access | [33](../../docs/33-billing-and-subscriptions.md) |
| [`src/store-notification.ts`](src/store-notification.ts) | App Store notifications: size cap, then signature, then storage | [37](../../docs/37-mobile-apps-and-stores.md) |
| [`src/email.ts`](src/email.ts) | Mock outbox vs. live send-only key | [02](../../docs/02-scope-and-stack.md) |
| [`src/crypto-shred.ts`](src/crypto-shred.ts) | Per-user data keys wrapped with a master key; erase a user by deleting one key | [22](../../docs/22-advanced-techniques.md) |
| [`src/audit-log.ts`](src/audit-log.ts) | Hash-chained audit log, race-safe appends, chain verification (incremental from a checkpoint every 30 minutes, the whole chain daily) | [22](../../docs/22-advanced-techniques.md) |
| [`src/honeytoken.ts`](src/honeytoken.ts) | Decoy paths and a canary API key that raise an alert | [22](../../docs/22-advanced-techniques.md) |
| [`src/retention.ts`](src/retention.ts) | Daily retention job: deletes expired sessions, magic links, invites, rate-limit windows, stale unconfirmed sign-ups, CSP reports and webhook ids older than 30 days and expired approval ids, and records the counts in the audit log | [10](../../docs/10-privacy-and-gdpr.md) |
| [`src/gpc.ts`](src/gpc.ts) | Global Privacy Control: drop optional cookies when `Sec-GPC: 1`; `Vary: Sec-GPC` on both variants | [22](../../docs/22-advanced-techniques.md) |
| [`src/csp-report.ts`](src/csp-report.ts) | Size-limited, trimmed, capped CSP report endpoint | [22](../../docs/22-advanced-techniques.md) |
| [`src/invites.ts`](src/invites.ts) | Team invites: hashed, single-use, expiring tokens bound to one email and tenant; role never above the inviter's, re-checked on accept | [Team invites](../../docs/feature-threats/team-invites.md) |
| [`src/api-keys.ts`](src/api-keys.ts) | API keys: public prefix + hashed secret, shown once, scoped, tenant-bound, revocable, expiring, last-used tracking | [API keys](../../docs/feature-threats/api-keys.md) |
| [`src/upload.ts`](src/upload.ts) | Upload checks: magic-byte allowlist (no SVG or HTML), extension match, streamed size cap, random storage key, attachment download headers | [File uploads](../../docs/feature-threats/file-uploads.md) |
| [`migrations/`](migrations) | Schema: sessions, tokens, rate limits, spend, audit log (hash chain in `0002`), webhook events, user keys, CSP reports, memberships, invites and API keys (`0004`), RAG documents (`0005`), single-use approval ids and the audit checkpoint (`0006`), jobs, subscriptions and access holds (`0007`) | [12](../../docs/12-shipping-safely.md) |

## Run it

```bash
npm install
npm test            # 209 tests: unit + integration in the Workers runtime with D1
npm run typecheck
cp .dev.vars.example .dev.vars   # local-only MODE=mock, ALLOW_MOCK=true, APP_ORIGIN=http://localhost:8787
npx wrangler d1 migrations apply secure-mvp-example --local
npx wrangler dev    # http://localhost:8787, mock mode (from .dev.vars)
```

Try it:

```bash
curl -s localhost:8787/api/subscribe -H 'content-type: application/json' \
  -d '{"email":"you@example.com","turnstile":"mock-pass"}'
# then read the confirmation link from the local outbox:
npx wrangler d1 execute secure-mvp-example --local --command "SELECT body FROM outbox"
```

## Proof that retention ran

A cron (`17 3 * * *` in `wrangler.toml`, `RETENTION_CRON` in [`src/retention.ts`](src/retention.ts)) runs the retention job once a day. Every run, even one that deletes nothing, appends one entry to the hash-chained audit log: actor `system:retention`, action `retention.run`, and in `detail` the number of rows deleted per table (counts only, never the rows). The chain check runs right after it, so editing or removing an entry (other than the newest) raises the `audit_chain_broken` alert.

To show a customer, auditor or yourself that retention runs:

```bash
# The latest run
npx wrangler d1 execute secure-mvp-example --remote --command \
  "SELECT datetime(at/1000, 'unixepoch') AS ran_at, detail, hash FROM audit_log WHERE action = 'retention.run' ORDER BY id DESC LIMIT 1"
# Days in the last 30 with no run (should return nothing; today shows up until the 03:17 UTC run)
npx wrangler d1 execute secure-mvp-example --remote --command \
  "WITH RECURSIVE d(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM d WHERE n < 29) SELECT date('now', '-' || n || ' day') AS day FROM d WHERE date('now', '-' || n || ' day') NOT IN (SELECT date(at/1000, 'unixepoch') FROM audit_log WHERE action = 'retention.run')"
```

The rules: sessions past their idle or absolute timeout; magic links past expiry; invites never accepted and expired or revoked over 30 days ago (accepted invites stay as the record of who added whom); rate-limit windows older than 2 days; subscribers still `pending` 5 days after their confirmation link expired (about 7 days after the last sign-up request); CSP reports and webhook event ids older than 30 days; single-use AI approval ids once their token has expired. Active, unsubscribed, complained and bounced subscribers are never deleted: they are the consent record and the suppression list. The audit log is not pruned, because deleting its oldest rows would break the chain. Tests: [`test/retention.test.ts`](test/retention.test.ts).

## Going live

`wrangler.toml` already ships production defaults that fail closed: `MODE = "live"`, no `ALLOW_MOCK`, and no `APP_ORIGIN`, so until you set `APP_ORIGIN` to your `https` origin every request gets `503 misconfigured` (mock mode exists only in your local `.dev.vars`). Set `APP_ORIGIN`, create a real D1 database and put the secrets in the secret store:

```bash
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put EMAIL_SEND_KEY
npx wrangler secret put WEBHOOK_SECRET
openssl rand -base64 32 | npx wrangler secret put DATA_KEK     # crypto-shredding master key
openssl rand -base64 32 | npx wrangler secret put IP_HASH_KEY  # keyed hashes of IPs in the audit log
npx wrangler secret put CANARY_API_KEY                          # the decoy key you plant somewhere
```

Back up `DATA_KEK` the way chapter 11 describes for backup keys: without it, every encrypted field is lost.
