# Worker examples

Small, dependency-free TypeScript modules for Cloudflare Workers that implement the playbook. Each one is short enough to read in a minute.

| File | What it does | Chapter |
|---|---|---|
| [`src/session.ts`](src/session.ts) | Opaque sessions stored as hashes, `__Host-` cookie, idle + absolute timeout, sign out everywhere | [04](../../docs/04-sessions-and-login.md) |
| [`src/csrf.ts`](src/csrf.ts) | Layered CSRF: Fetch Metadata, Origin fallback, synchronizer token | [05](../../docs/05-csrf-and-headers.md) |
| [`src/webhook-verify.ts`](src/webhook-verify.ts) | Standard Webhooks / Svix HMAC verification with replay window and key rotation | [08](../../docs/08-webhooks.md) |
| [`src/turnstile.ts`](src/turnstile.ts) | Server-side bot check | [07](../../docs/07-forms-and-abuse.md) |
| [`src/rate-limit.ts`](src/rate-limit.ts) | Strongly consistent fixed-window rate limit in D1 | [07](../../docs/07-forms-and-abuse.md) |
| [`src/cost-cap.ts`](src/cost-cap.ts) | Daily budget checked before any paid call, fails closed | [02](../../docs/02-scope-and-stack.md) |
| [`schema.sql`](schema.sql) | Tables for sessions, rate limits, spend and an append-only audit log | |

```bash
npm install
npm test         # vitest: crypto, cookies, CSRF, webhook signatures
npm run typecheck
```
