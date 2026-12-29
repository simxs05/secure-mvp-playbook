# Payments: checkout, webhooks and entitlements

With a hosted checkout (Stripe Checkout, Paddle, Lemon Squeezy and similar), card data never touches you. What remains yours is the logic around it: which price is charged, when a customer gets access, and whether the event that says "paid" is real.

## What goes wrong

- **Race conditions mint money.** In May 2015 Egor Homakov showed that Starbucks' gift card transfer could be raced: confirming the same transfer from two sessions at once sent $5 twice from a card holding $5, so his cards went from $15 to $20 in total. He wrote that the bug is very common on sites with balances, vouchers or other limited resources ([his write-up](https://sakurity.com/blog/2015/05/21/starbucks.html), [Schneier](https://www.schneier.com/blog/archives/2015/05/race_condition_.html)).
- **Forged "payment succeeded" events.** A webhook URL is public. If the handler doesn't verify the signature on the raw body, anyone can post a fake `checkout.session.completed` and unlock a plan. Payment providers document signature verification for this reason (for example Stripe's webhook signature docs); this is an attack class, not a single named incident.
- **Access granted from the redirect.** The browser lands on `/success?session_id=...` and the app unlocks the plan. The page can be visited without paying, and payments that complete later (bank debits, 3-D Secure) never trigger it.
- **Client-chosen prices.** The checkout request carries `amount` or `price` and the server passes it on. A classic class (OWASP business logic testing), still found in bug bounty programs.
- **Card testing.** Bots run stolen cards through a cheap checkout to find live ones; you pay fees and disputes, and your provider may flag the account. Stripe publishes guidance on preventing it.
- **Entitlements that never end.** A cancelled, refunded or disputed subscription keeps its access because only the "paid" event was handled.

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Forged webhook | Verify the signature on the raw body before parsing | Existing: `examples/worker/test/security.test.ts`: *accepts a valid signature*; *rejects a tampered body*; `examples/worker/test/app.test.ts`: *rejects bad signatures and old timestamps* |
| Replayed webhook | Timestamp window (5 minutes) | Existing: `examples/worker/test/security.test.ts`: *rejects replays outside the 5-minute window* |
| Provider retries, you grant twice | Idempotency by event ID, recorded in the same transaction as the effect | Existing: `examples/worker/test/app.test.ts`: *unsubscribes on a complaint, and processes each event only once* (email events; payment events use the same handler shape) |
| Secret rotation breaks verification, someone disables it | Accept current and previous secret during rotation only | Existing: `examples/worker/test/security.test.ts`: *accepts the previous secret while a rotation is in progress, and only then* |
| Access unlocked from the success redirect | Entitlements change only in the webhook handler; the success page reads state, never writes it | Write this test: GET `/success?session_id=cs_fake` leaves the user's `plan` unchanged |
| Client sends its own price or quantity limits | Create the checkout session on the server from your own price IDs; reject unknown IDs | Write this test: POST `/api/checkout` with `{"price":"price_unknown"}` or `{"amount":1}` returns 400 and creates no session |
| Event for one customer applied to another | Map the provider customer ID to your user on your side (stored at checkout creation); ignore user IDs in event metadata that don't match | Write this test: a signed event whose `customer` belongs to user A but whose metadata names user B changes only A, or nothing |
| Double spend of credits or balance under concurrency | Atomic conditional update (`UPDATE ... SET balance = balance - ?1 WHERE id = ?2 AND balance >= ?1`) | Existing (same pattern, AI budget): `examples/worker/test/app.test.ts`: *does not overspend under concurrent reservations* |
| Access kept after cancel, refund or dispute | Handle the end events (`customer.subscription.deleted`, `charge.refunded`, `charge.dispute.created` for Stripe) and derive access from current subscription status | Write this test: after a signed `customer.subscription.deleted`, the entitlement check for that user returns false |
| Out-of-order events (an old "active" after a newer "canceled") | Treat the event as a signal and fetch the current object from the provider; write only if this fetch started later than the stored one. Don't order by the event's `created`: it has one-second precision and Stripe [says not to](https://docs.stripe.com/webhooks#event-ordering) | Write this test: deliver `canceled`, then a late `active` event, while the provider API returns canceled; the final state is canceled |
| Card testing | Bot check and rate limits on creating checkout sessions; provider fraud rules on | Existing: `examples/worker/test/app.test.ts`: *requires the bot check*; *rate limits per IP* (on signup; apply the same to checkout) |
| Refunds by an insider | Refunds need a role, have a daily limit and are written to the audit log | Write this test: a support user above the daily refund limit gets 403, and each refund adds one audit row |

## Minimal secure implementation

### Cloudflare Workers + D1

`emailWebhook()` in [`examples/worker/src/index.ts`](../../examples/worker/src/index.ts) is the shape: raw body, verify, check the event ID, then apply the effect and record the ID in one `DB.batch`. For Stripe, the signature scheme differs (`Stripe-Signature: t=...,v1=...`, HMAC-SHA256 over `t.body`), so use Stripe's documented verification (its SDK's `constructEventAsync` works on Workers with WebCrypto) instead of `webhook-verify.ts`, and keep the rest:

```ts
const event = await stripe.webhooks.constructEventAsync(raw, sig, env.STRIPE_WEBHOOK_SECRET); // throws if invalid
const seen = await env.DB.prepare("SELECT 1 FROM webhook_events WHERE id = ?1").bind(event.id).first();
if (seen) return json({ ok: true, duplicate: true });
const stmts = [env.DB.prepare("INSERT INTO webhook_events (id, received_at) VALUES (?1, ?2)").bind(event.id, Date.now())];
if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
  const fetchedAt = Date.now(); // before the fetch, so a slower, older fetch can't overwrite a newer one
  const sub = await stripe.subscriptions.retrieve(event.data.object.id); // current state, not the event's copy
  stmts.push(env.DB.prepare("UPDATE accounts SET plan_status = ?2, plan_updated_at = ?3 WHERE stripe_customer = ?1 AND plan_updated_at < ?3")
    .bind(sub.customer, sub.status, fetchedAt));
}
await env.DB.batch(stmts);
```

`plan_updated_at` holds milliseconds here. If you copied an earlier version that stored `event.created` (seconds), new writes still win because milliseconds are larger. The full state machine, reconciliation and dunning are in [chapter 33](../33-billing-and-subscriptions.md).

### Supabase + Next.js

- A Route Handler (`app/api/stripe/webhook/route.ts`) reads `await req.text()`, verifies, and writes with a server-only service-role client. It must be on your middleware's machine allowlist, not behind the session gate (see `classifies machine, public and protected paths` in `examples/vercel/test/vercel.test.ts`).
- Entitlements live in a table clients can **read** under RLS but never write: no `insert`/`update` policy for `authenticated`, so a user can't grant themselves a plan from the browser.
- Checkout sessions are created in a Server Action from a server-side price map, with `client_reference_id` set to the user's ID and the customer ID stored before redirecting.

## Checklist

- [ ] Hosted checkout; no card data on your servers
- [ ] Prices and quantities from the server only
- [ ] Webhook: raw body verified, replay window, idempotent by event ID in one transaction
- [ ] Access changes only from webhooks; the success page never writes
- [ ] End events handled; out-of-order events can't resurrect access
- [ ] Customer mapping stored on your side
- [ ] Balances and credits updated atomically
- [ ] Bot check and limits on checkout creation; provider fraud rules on
- [ ] Refunds role-gated, limited and audited

---

[← File uploads](file-uploads.md) · [Feature threats](README.md) · [API keys →](api-keys.md) · [Contents](../../README.md#contents)
