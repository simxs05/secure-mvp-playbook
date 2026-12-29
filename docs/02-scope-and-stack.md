# 02 · Scope and stack

## What goes wrong

- The MVP grows a server, a queue, a cache and three SaaS tools before anything needs them. Each one is a new place to misconfigure. They all have their moment: [chapter 31](31-scaling-and-load-testing.md#7-the-ladder) lists the signal for each.
- A free tier quietly hits a limit in production (CPU time, writes per day) and the app fails at the worst moment.
- An AI or enrichment feature loops on a bug overnight and spends hundreds of dollars before anyone notices.
- A developer runs the app locally against real providers and emails real customers from a test.

## The decisions

### Static first, serverless for the rest

Marketing pages ship as static files on an edge host. There is no server to patch, no database behind them, and the attack surface is close to zero. Only the parts that must be dynamic (forms, admin, webhooks) run as edge functions.

| Layer | Choice | Why |
|---|---|---|
| Pages | Static files on the edge | Nothing to attack, fast, free |
| API | Edge functions (e.g. Cloudflare Workers) | No servers to patch, scales to zero |
| Data | Managed SQLite/Postgres (e.g. D1) | Strong consistency for auth and limits |
| Files | Object storage with signed URLs | Private by default |
| Email | One transactional provider, send-only key | Small blast radius |

### Know your quotas before you build

Write down the request, CPU, database read/write and storage limits of every free tier you rely on, next to the feature that consumes them. Batch jobs (sending a newsletter, nightly cleanup) should be designed to fit inside those limits, with a cursor so they can resume, not one giant loop.

### Hard cost caps, checked before the call

Every paid call (AI, enrichment, SMS) **reserves** its estimated cost before it runs, and records the difference to the real cost after. If the reservation fails, the paid call does not run. This is the difference between an alert at 9am and a bill at 9am.

The check and the reservation must be **one atomic statement**. "Read today's spend, then insert" lets 50 parallel requests all read "under budget" and all spend. The example uses a single `INSERT ... SELECT ... WHERE total + estimate <= cap` and a test that fires 20 reservations at once and proves the cap holds.

### Development is safe by default

Local and preview environments run in mock mode. Messages go to an outbox table, payments to a fake processor, bot checks accept a fixed test token. Live mode is a deliberate switch, and mock mode refuses to run in production ([chapter 01](01-principles.md)).

## In this repo

- [`src/cost-cap.ts`](../examples/worker/src/cost-cap.ts): `reserveBudget()` and `reconcileSpend()`. Tests: *"reserves budget atomically and fails closed at the cap"*, *"does not overspend under concurrent reservations"* in [`test/app.test.ts`](../examples/worker/test/app.test.ts).
- [`src/email.ts`](../examples/worker/src/email.ts): mock mode writes to `outbox`; live mode uses a send-only key.
- [`wrangler.toml`](../examples/worker/wrangler.toml): local defaults are mock mode; production secrets are never in the file.

## Common mistakes

- Treating the cost cap as an alert instead of a gate.
- Sharing one database between preview and production "for now".
- Using a key-value store with eventual consistency for rate limits or sessions, then wondering why limits leak under load. Use the strongly consistent database for anything security related.

## Checklist

- [ ] Every component has a reason to exist; static where possible
- [ ] Free-tier limits written down next to the features that use them
- [ ] Daily cost cap checked before every paid call, fails closed
- [ ] Mock mode is the local default and cannot run in production

---

[← Principles](01-principles.md) · [Contents](../README.md#contents) · [Accounts and 2FA →](03-accounts-and-2fa.md)
