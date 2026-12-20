# 07 · Forms and abuse

Public forms are the main attack surface of a small product. A newsletter form can be abused to email strangers from your domain and wreck its reputation. Code: [`turnstile.ts`](../examples/worker/src/turnstile.ts), [`rate-limit.ts`](../examples/worker/src/rate-limit.ts).

- A bot challenge (e.g. Cloudflare Turnstile), **validated server-side**, plus a honeypot field.
- Rate limits per IP and per email address, with a short cool-down.
- Reject malformed, disposable and no-MX email domains before anything is sent.
- **Double opt-in** for any list: confirmation tokens are random, single-use, time-limited and stored only as hashes. Unconfirmed sign-ups are deleted after a few days.
- One-click unsubscribe that always works, and a suppression list that is never re-imported.

---

[← Secrets and API keys](06-secrets-and-keys.md) · [Contents](../README.md#contents) · [Webhooks and integrations →](08-webhooks.md)
