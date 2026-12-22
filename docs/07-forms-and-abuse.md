# 07 · Forms and abuse

## What goes wrong

A public signup form looks harmless. In practice:

- **List bombing:** a bot submits thousands of strangers' addresses. Your system emails all of them "confirm your subscription". Your domain's reputation collapses and your provider suspends you.
- **Spam signups** fill your list with fake addresses and ruin your open rates.
- **Enumeration:** "this email is already subscribed" tells anyone who is on your list.
- **Cost attacks:** every submission triggers a paid email or AI call.

## The decisions

The example's `POST /api/subscribe` runs these checks **in this order**, cheapest first:

1. **Body limits.** Only JSON or form data, at most 4 KB, counted **while streaming** ([`src/body.ts`](../examples/worker/src/body.ts)): `Content-Length` is only a first check, because a chunked request has none, and `req.text()` would read the whole body before you could say no. Past the cap the stream is cancelled and the answer is `413`. Parsed defensively: malformed input becomes an empty object, and a field that should be text but arrives as an object or array (`{"email":{"toString":1}}`) gets a `400`, never a `500` from `String()` throwing, which an unauthenticated client could otherwise use to trip your error-spike alert.
2. **Honeypot.** A hidden `website` field that humans never fill. If it has a value, the request gets the same `202` as a real signup and nothing happens. Bots learn nothing.
3. **Email validation.** Length limits on local part and domain, a plausible TLD. In production, also reject disposable domains and domains with no MX record.
4. **Bot check.** Cloudflare Turnstile, verified **server-side** against the siteverify endpoint. The widget alone proves nothing.
5. **Rate limits, two keys.** 5 per 10 minutes per IP and 3 per hour per email. Per-IP stops a single bot; per-email stops someone bombing one victim from many IPs. Stored in the strongly consistent database, using one atomic `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement. **Key on what the attacker can't cheaply change** ([`src/rate-limit.ts`](../examples/worker/src/rate-limit.ts)): an IPv6 client usually controls a whole `/64`, so the per-IP key is the `/64` prefix (`ipBucket`), not the full address; and `victim+1@example.com`, `victim+2@example.com` land in one inbox, so the per-email key is the address lower-cased with the `+tag` removed (and Gmail's ignored dots), hashed (`emailBucket`). The stored and mailed address stays exactly as typed. There is no per-domain bucket on purpose: one attacker could then block every sign-up from `gmail.com`.
6. **Double opt-in.** A random 256-bit token, stored only as a SHA-256 hash, valid for 48 hours, consumed in a single atomic `UPDATE`. The link in the email opens a page with a confirm button; only the `POST` consumes the token, because email security scanners open every link and would otherwise "confirm" addresses on their owners' behalf. Only confirmed addresses ever receive marketing email.
7. **Suppression wins.** Addresses that complained or bounced are never re-mailed, whoever submits them again. The check is the `WHERE` of the upsert itself, not a `SELECT` before it, so a complaint webhook that lands between the two can't be overwritten back to `pending` (a mail is sent only when the upsert changed a row). Rate-limit keys use a hash of the email, not the email itself.
8. **Same answer for everyone.** New, pending and already-active addresses all get `{"ok":true}` with `202`.

### Unsubscribe and suppression

One-click unsubscribe that always works, and bounces and complaints from the email provider automatically move an address to `unsubscribed` ([chapter 08](08-webhooks.md)). Never re-import a suppressed address from an old export.

## In this repo

- [`src/index.ts`](../examples/worker/src/index.ts): `subscribe()` and `confirm()`.
- [`src/rate-limit.ts`](../examples/worker/src/rate-limit.ts), [`src/turnstile.ts`](../examples/worker/src/turnstile.ts).
- Tests in [`test/app.test.ts`](../examples/worker/test/app.test.ts):
  - *creates a pending subscriber, emails a link, and confirms once* (also asserts only the hash is stored)
  - *rejects expired confirmation tokens*
  - *silently drops honeypot submissions*
  - *requires the bot check*
  - *rate limits per IP*
  - *gives the same answer for new and existing emails (no enumeration)*
  - *rate limit windows reset*

## Common mistakes

- Validating the bot token only in the browser.
- Rate limiting in an eventually consistent key-value store; parallel requests slip through.
- Sending the confirmation email before the rate limit check.
- Storing the raw confirmation token "to resend it later".

## Checklist

- [ ] Size limits and defensive parsing
- [ ] Honeypot + server-side bot check
- [ ] Rate limits per IP and per email, strongly consistent
- [ ] Double opt-in with hashed, expiring, single-use tokens
- [ ] Same response for every outcome
- [ ] Bounces and complaints suppress automatically

---

[← Secrets and API keys](06-secrets-and-keys.md) · [Contents](../README.md#contents) · [Webhooks and integrations →](08-webhooks.md)
