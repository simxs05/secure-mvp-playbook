# 06 · Secrets and API keys

## What goes wrong

- A key is committed "just for a minute" and pushed. Public repos are scraped for keys within minutes; private repos leak later through forks, CI logs or a laptop.
- A key with full permissions is used for a job that needed one permission. When it leaks, everything leaks.
- A key is shared with a contractor, the contractor leaves, the key stays the same forever.
- Customers' own API keys are stored in plain text in your database. One SQL injection or one leaked backup exposes all of them.

## The decisions

### Where secrets live

| Secret | Lives in | Never in |
|---|---|---|
| Runtime keys (email, bot check, webhook secret) | Platform secret store (`wrangler secret put`) | Repo, `wrangler.toml`, frontend |
| CI deploy token | CI secret store, scoped + expiring | Developer laptops |
| Local development | `.dev.vars` (git-ignored), example in `.dev.vars.example` | Chat, tickets, email |

The [`.gitignore`](../.gitignore) blocks `.env*`, `.dev.vars*`, `*.pem` and `*.key`. Add a secret scanner to pre-commit and CI as a second net.

### One key per job

- A **send-only** email key for transactional mail. It cannot read or export contacts.
- A separate full-access key only for the one job that needs it, and only on the server.
- A webhook signing secret per integration, so rotating one does not break the others.

### Encrypt what you store on behalf of customers

If your product stores customers' third-party credentials, encrypt each one at rest with a key that exists only inside the server runtime (a platform secret), never in the database. A database leak alone then yields ciphertext. Decrypt only at the moment of use, and never log the plaintext.

### Rotation

- On a schedule (every 6 months is a reasonable default for small teams).
- Immediately when someone with access leaves, or when a key appears anywhere it should not.
- Support **two valid keys at once** during rotation. The webhook verifier in this repo already accepts several signatures in one header for exactly this reason.

## In this repo

- [`wrangler.toml`](../examples/worker/wrangler.toml): only non-secret config; a comment lists the secrets to set with `wrangler secret put`. The webhook secret in it is an obvious dev-only placeholder.
- [`.dev.vars.example`](../examples/worker/.dev.vars.example) and the root [`.gitignore`](../.gitignore).
- [`src/webhook-verify.ts`](../examples/worker/src/webhook-verify.ts): accepts multiple `v1,` signatures for zero-downtime rotation. Test: *accepts when one of several rotated signatures matches*.
- Rotation from our side too: the webhook route checks `WEBHOOK_SECRET` and, while it is set, `WEBHOOK_SECRET_PREVIOUS`. Test: *accepts the previous secret while a rotation is in progress, and only then*.
- [`src/crypto-shred.ts`](../examples/worker/src/crypto-shred.ts): the master key `DATA_KEK` can be rotated without downtime. Reads fall back to `DATA_KEK_PREVIOUS`, and `rewrapUserKeys()` moves every data key to the new master key. Test: *re-wraps every data key under a new DATA_KEK without losing data*.
- [Operations](operations.md): an inventory of every secret in the examples with a rotation cadence, and step-by-step runbooks for both rotations.

## Common mistakes

- `console.log(env)` while debugging.
- Putting a secret in a `vars` block because it was quicker than a secret.
- Rotating a key without a list of every place it is used.

## Checklist

- [ ] No secret in git history (scan it once, then in CI)
- [ ] Secrets only in the platform / CI secret stores
- [ ] One key per job; least permissions; expiry where supported
- [ ] Customer credentials encrypted at rest with a runtime-only key
- [ ] Rotation schedule written down; two-key overlap supported

See also: [chapter 28](28-team-secrets-and-access.md) for sharing secrets in a team, secret managers compared and giving AI agents access.

---

[← CSRF and security headers](05-csrf-and-headers.md) · [Contents](../README.md#contents) · [Forms and abuse →](07-forms-and-abuse.md)
