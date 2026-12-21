# Threat model: marketplace with payments

A two-sided product: sellers list goods or services, buyers order and pay, the platform takes a fee and pays sellers out. Payments run through a provider such as Stripe Connect. Order state changes on payment webhooks. Sellers go through identity checks (KYC) before they can be paid.

## What's different about it

- **Assets:** money in flight (charges, refunds, payouts), seller bank details, KYC documents (ID scans, addresses, tax numbers), order and shipping data, ratings and reviews.
- **Actors:** buyers, sellers, fraudsters posing as either, stolen-card testers, account takeover crews who want payouts, and insiders with refund rights.
- **Trust boundaries:** browser → checkout (prices, quantities). Payment provider → your webhook. Your app → payout provider. Buyer ↔ seller (messages, disputes). Support staff → refund and payout tools.

## Extra threats

| STRIDE | Threat | Concrete scenario | Control | Where in this repo |
|---|---|---|---|---|
| S | Forged or replayed payment webhook | An attacker posts a fake `payment_intent.succeeded` to your webhook URL and the order ships. Or a real event is replayed and the order is fulfilled twice. | Verify the signature on the raw body, a replay window, idempotency by event ID recorded in the same transaction as the effect. Fulfil only from the webhook, never from the browser redirect. | [08](../08-webhooks.md), [19 Payments](../19-more-attack-surfaces.md#payments), [`webhook-verify.ts`](../../examples/worker/src/webhook-verify.ts) and `emailWebhook()` in [`index.ts`](../../examples/worker/src/index.ts). Test: *unsubscribes on a complaint, and processes each event only once*. The example handles email events; a payment handler is the same pattern, not in this repo. |
| T | Price tampering | The checkout request sends `price: 1` and the server trusts it. | Create the charge on the server from your own price IDs; ignore client amounts. | [19 Payments](../19-more-attack-surfaces.md#payments). Code: not in this repo. |
| S | Account takeover to redirect payouts | A phished seller logs in, changes the bank account and email, and the next payout goes to the attacker. | Step-up authentication (passkey or MFA) for bank and email changes, a notification to the **old** email, and a payout hold (for example 72 hours) after any bank change. | Sessions and passkeys: [04](../04-sessions-and-login.md), [22 §7](../22-advanced-techniques.md). Step-up and payout holds: not in this repo. |
| I | IDOR on orders | `GET /orders/1043` returns another buyer's address because the handler checks login but not ownership. | Every read filters by the caller's ID in the database (RLS), not just "is logged in". Random IDs help but are not the control. Test buyer A reading buyer B's order. | RLS pattern and tests: [15](../15-supabase.md), [`security.test.sql`](../../examples/supabase/supabase/tests/security.test.sql). Order tables: not in this repo. |
| T | Refund and dispute abuse | A support agent refunds orders to a card they control, or a buyer claims non-delivery on every order. | Refunds only to the original payment method, limits per agent per day, a second approver above a threshold, every refund in the audit log. Track refund rate per buyer. | Audit log: [`audit-log.ts`](../../examples/worker/src/audit-log.ts), [22 §2](../22-advanced-techniques.md). Refund limits: not in this repo. |
| D | Card testing | Bots run thousands of stolen cards through a $1 checkout to find live ones; you pay fees and get flagged by the provider. | Bot check and rate limits on checkout, the provider's fraud rules on, a minimum amount, alerts on a spike in declines. | Turnstile and rate limits: [07](../07-forms-and-abuse.md), [`turnstile.ts`](../../examples/worker/src/turnstile.ts), [`rate-limit.ts`](../../examples/worker/src/rate-limit.ts). Decline alerts: not in this repo. |
| I | KYC data exposure | ID scans sit in a public storage bucket, or support staff can browse every seller's passport. | Let the payment provider collect and hold KYC documents where possible. If you must store them: private bucket, short-lived signed URLs, access logged, short retention, encryption per user so erasure is real. | Uploads: [19 File uploads](../19-more-attack-surfaces.md#file-uploads). Per-user encryption: [`crypto-shred.ts`](../../examples/worker/src/crypto-shred.ts), [22 §1](../22-advanced-techniques.md). Retention: [10](../10-privacy-and-gdpr.md). |
| R | "I never changed my payout details" | A seller disputes a payout change and you can't show what happened. | Audit row for every bank, email and payout-setting change, with the session and a keyed IP hash. | [`audit-log.ts`](../../examples/worker/src/audit-log.ts), keyed IP hash in [`crypto.ts`](../../examples/worker/src/crypto.ts) |

## Checklist

- [ ] Payment webhooks verified on the raw body, idempotent by event ID, fulfilment only from webhooks
- [ ] Prices and amounts computed on the server
- [ ] Step-up auth and a payout hold after bank or email changes; notify the old address
- [ ] Ownership checked in the database for every order, message and payout read
- [ ] Refund limits, second approver, audit trail
- [ ] Bot check and rate limits on checkout; provider fraud rules on
- [ ] KYC documents held by the provider, or private, logged, encrypted and time-limited

---

[← Threat models](README.md) · [Threat model](../threat-model.md) · [Contents](../../README.md#contents)
