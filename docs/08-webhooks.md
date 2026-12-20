# 08 · Webhooks and integrations

Code: [`webhook-verify.ts`](../examples/worker/src/webhook-verify.ts) (Standard Webhooks / Svix format).

- Verify the signature on the **raw** request body, before parsing JSON.
- Reject missing headers and timestamps older than ~5 minutes (replay protection).
- Compare signatures in constant time.
- Process each event idempotently by event ID, so retries never double-act.
- Prefer symmetric signatures (HMAC-SHA256) for your own signed links and webhooks: simple, fast, and already considered post-quantum safe.
- Every background job logs its run, result and error, so failures are visible the same day.

---

[← Forms and abuse](07-forms-and-abuse.md) · [Contents](../README.md#contents) · [AI features →](09-ai-features.md)
