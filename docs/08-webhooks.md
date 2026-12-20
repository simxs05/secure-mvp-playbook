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

### Idempotency by event ID, atomically

If the event ID is recorded first and the processing fails afterwards, the provider's retry is treated as a duplicate and the event is **lost for good** (a lost complaint means you keep emailing someone who marked you as spam). So the example records the event ID **and** applies its effects in one atomic batch: either both happen or neither does, and the retry processes it. A repeat of a fully processed event returns `200` with `duplicate: true` so the provider stops retrying.

### HMAC or public-key signatures?

- **HMAC (shared secret)** when exactly two parties share the secret: you and one provider, or your own server signing links only it will verify. Simple and fast.
- **Public-key signatures (Ed25519, ES256, RS256)** when third parties must *verify* without being able to *forge*. With HMAC, every verifier holds the signing key.

The real-world risk today is key distribution and rotation, not quantum computers. (HMAC-SHA256 is also not weakened by them the way RSA and elliptic curves are, which is a nice property, not the reason to choose it.)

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
