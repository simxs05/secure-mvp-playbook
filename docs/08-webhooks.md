# 08 · Webhooks and integrations

## What goes wrong

A webhook endpoint is a public URL that changes your data. Anyone who finds it can call it.

- **Forged events:** an attacker posts `{"type":"email.complained","data":{"to":["ceo@client.com"]}}` and silently unsubscribes your best contacts, or posts fake "payment succeeded" events.
- **Replays:** a real, correctly signed event is captured and sent again later.
- **Double processing:** the provider retries after a timeout and you act twice (two refunds, two welcome emails).
- **Parsing before verifying:** the body is parsed and re-serialised before the signature check, so the bytes no longer match, so someone "temporarily" disables verification.

## The decisions

### Verify the raw body, first

Read the body as text, verify, and only then parse it. The example implements the Standard Webhooks / Svix scheme used by many email and payment providers:

```
signed_content = "{webhook-id}.{webhook-timestamp}.{raw body}"
signature      = base64(HMAC-SHA256(secret, signed_content))
header         = "v1,<signature> v1,<signature-for-rotated-key>"
```

### Replay window

The timestamp must be within **5 minutes** of now, in either direction. Older or future-dated events are rejected even with a valid signature.

### Constant-time comparison

Signatures are compared with a constant-time function, so response timing does not reveal how many characters matched.

### Idempotency by event ID

The event ID is inserted into a `webhook_events` table with `ON CONFLICT DO NOTHING`. If nothing was inserted, the event was already processed: return `200` with `duplicate: true` so the provider stops retrying, and do nothing else.

### Symmetric signatures are fine (and future-proof)

HMAC-SHA256 depends on a shared secret, not on RSA or elliptic curves, so it is not weakened by future quantum computers the way public-key signatures are. For your own signed links and webhooks, prefer it over RS256/ES256 tokens.

### Integrations in general

- Timeouts and retries with backoff on every outbound call.
- Log each background job: start, result, error. A silent failure is worse than a loud one.

## In this repo

- [`src/webhook-verify.ts`](../examples/worker/src/webhook-verify.ts) and `emailWebhook()` in [`src/index.ts`](../examples/worker/src/index.ts).
- Tests: *accepts a valid signature*, *accepts when one of several rotated signatures matches*, *rejects a tampered body*, *rejects replays outside the 5-minute window*, *rejects missing headers*, *unsubscribes on a complaint, and processes each event only once*, *rejects bad signatures and old timestamps*.

## Common mistakes

- `await req.json()` before verifying.
- Returning `500` for duplicates, which makes the provider retry forever.
- One shared secret for every integration.

## Checklist

- [ ] Signature verified on the raw body before parsing
- [ ] Timestamp window, constant-time compare, multiple signatures for rotation
- [ ] Idempotent by event ID; duplicates return 200
- [ ] Outbound calls have timeouts, retries and logs

---

[← Forms and abuse](07-forms-and-abuse.md) · [Contents](../README.md#contents) · [AI features →](09-ai-features.md)
