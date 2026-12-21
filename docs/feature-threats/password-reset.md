# Password reset, magic links and account recovery

Recovery is a second front door that skips the password. Whatever your login requires, an attacker only needs to beat the weakest way back in. Magic-link sign-in is the same mechanism used every day, so this page covers both.

## What goes wrong

- **The reset goes to the attacker's address.** GitLab CVE-2023-7028 (CVSS 10, patched January 2024): a flaw in email verification let password-reset emails be delivered to an unverified address the attacker supplied, so accounts without 2FA could be taken over with no user interaction. It came from a feature added in 16.1.0 that allowed resets through a secondary email ([NVD](https://nvd.nist.gov/vuln/detail/CVE-2023-7028), [Help Net Security](https://www.helpnetsecurity.com/2024/01/12/cve-2023-7028/)).
- **The link points at the attacker's host.** Password reset poisoning: the app builds the reset URL from the request's `Host` (or `X-Forwarded-Host`) header, the attacker requests a reset for the victim with their own host in that header, and the victim's click sends the token to the attacker. PortSwigger documents it as a standard attack class ([Web Security Academy](https://portswigger.net/web-security/host-header/exploiting/password-reset-poisoning)).
- **Recovery through people.** In 2012 attackers got into journalist Mat Honan's Amazon account, used details from it to pass Apple support's identity check, and from his Apple ID took over his Google and Twitter accounts and remotely wiped his iPhone, iPad and MacBook (his own account in Wired). Support-desk recovery is part of your recovery flow, whether you wrote it down or not.
- **SMS as a recovery or login channel.** In August 2019 the Twitter account of Twitter's own CEO, Jack Dorsey, was hijacked: Twitter said the phone number on the account had been compromised through a security oversight by the mobile provider, which let someone send tweets by text message from that number. A phone number moves with the carrier, not with the person.
- **Email scanners click your links.** Security gateways (Microsoft Safe Links, Proofpoint and similar) fetch links in incoming mail before the person sees them. If GET consumes the token, the scanner signs in or the real user finds the link already used. This is a well-known operational pattern rather than a single incident.
- **Old links stay alive.** A user asks for three links; the first one, still sitting in a shared or compromised inbox, works for its whole lifetime. ASVS 5.0 requirement 6.6.2 asks that out-of-band tokens be bound to the request that created them and not usable for a previous or subsequent one.

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Account enumeration through the reset form | Same response and timing for known and unknown emails; send nothing for unknown ones | Existing: `examples/worker/test/app.test.ts`: *answers the same for unknown emails and sends nothing* |
| Inbox bombing and brute force from many IPs | Bot check plus rate limits per IP and per target email | Existing: `examples/worker/test/app.test.ts`: *limits sign-in emails per address across many IPs*; *requires the bot check* |
| Token guessed | 256-bit tokens from `crypto.getRandomValues` | Existing: `examples/worker/test/security.test.ts`: *makes unique 256-bit base64url tokens* |
| Database leak gives working links | Store only a hash of the token | Existing: `examples/worker/test/app.test.ts`: *creates a pending subscriber, emails a link, and confirms once* (same hashing helper as magic links) |
| Link replayed | Single use, consumed atomically | Existing: `examples/worker/test/app.test.ts`: *uses each magic link once and sets a hardened cookie* |
| Old link in an old email still works | Short expiry (10 minutes for sign-in links) and a new link revokes older unused ones | Existing: `examples/worker/test/app.test.ts`: *expires sign-in links after at most 10 minutes*; *revokes older unused sign-in links when a new one is issued* |
| Scanner prefetch consumes the token | GET shows a page with a button; only POST consumes | Existing: `examples/worker/test/app.test.ts`: *creates a pending subscriber, emails a link, and confirms once* (covers `/api/confirm`). Write this test for `/api/admin/verify`: a GET with a valid token returns 200 HTML and the `magic_links` row still has `used_at IS NULL` |
| Reset poisoning through the Host header | Build links only from a configured origin (`APP_ORIGIN`), never from request headers | Write this test: request a link with `Host: evil.example` and `X-Forwarded-Host: evil.example`; the emailed link must start with `env.APP_ORIGIN` |
| Reset sent to an attacker-chosen or unverified address | Look up the account by the submitted email and send only to the address stored on that account, verified; reject arrays and extra fields | Write this test: POST `{"email":["victim@x.com","attacker@y.com"]}` gets the normal response and nothing reaches `attacker@y.com` in the outbox |
| Attacker keeps a session after the victim resets | End every session on password reset and on recovery | Write this test: sign in twice, complete a reset, both old cookies get 401. (Sign-out everywhere itself is tested: *signs out everywhere*) |
| Token leaks through Referer or logs | `Referrer-Policy: no-referrer`; logs drop query-string token values | Existing: `examples/worker/test/app.test.ts`: *sends security headers on every response*; `examples/worker/test/observability.test.ts`: *drops the value of tokens in query strings and cookies but keeps the names* |
| Silent takeover | Email the account's address after any reset, recovery or email change, with a "this wasn't me" path | Write this test: after a reset, the outbox has a notification to the old address that contains no token |

## Minimal secure implementation

### Cloudflare Workers + D1

The admin sign-in in [`examples/worker/src/index.ts`](../../examples/worker/src/index.ts) (`magicLink()` and `verifyMagicLink()`) is the whole pattern: bot check, two rate limits, identical response, hashed token, one live link per user, 10-minute expiry, GET interstitial, atomic `UPDATE ... RETURNING` on POST, then a fresh `__Host-` session. A password reset is the same flow with a different final step:

```ts
// POST /api/reset/confirm  { token, newPassword }
const row = await db.prepare(
  "UPDATE reset_tokens SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2 RETURNING user_id",
).bind(await sha256Hex(token), now).first<{ user_id: string }>();
if (!row) return json({ error: "invalid_link" }, 400);
await setPassword(row.user_id, newPassword);          // Argon2id, breached-password check (chapter 19)
await revokeAllSessions(db, row.user_id);              // the attacker's session dies too
await sendEmail(env, storedEmailOf(row.user_id), "Your password was changed", "If this wasn't you, ...");
```

### Supabase + Next.js

Supabase Auth runs the reset and magic-link flows. Your job is the configuration around it:

- `resetPasswordForEmail(email, { redirectTo })` with `redirectTo` on the **exact** redirect allow list ([chapter 15 §4](../15-supabase.md#4-auth)); `site_url` checked character by character.
- Auth rate limits for emails sent and token verifications (see `examples/supabase/supabase/config.toml`), plus Turnstile on the form.
- `double_confirm_changes = true` so an email change needs both addresses.
- After `updateUser({ password })`, call `signOut({ scope: 'others' })` so other sessions end.
- The reset page is a Server Component that only renders a form; the exchange happens on submit, not on page load, so scanners can't consume it.

## Checklist

- [ ] Same answer for known and unknown accounts; bot check; per-IP and per-email limits
- [ ] Token: random, hashed, single use, 10 to 60 minutes, newest link only
- [ ] Links built from a configured origin, never from `Host` or `X-Forwarded-Host`
- [ ] Sent only to the verified address already on the account
- [ ] GET shows a button; POST consumes
- [ ] All sessions end after a reset; the user is notified at the old address
- [ ] No SMS-only recovery for accounts that matter; support-desk recovery has a written identity check
- [ ] Tests for reuse, expiry, enumeration, Host header and session revocation

---

[← Team invites](team-invites.md) · [Feature threats](README.md) · [File uploads →](file-uploads.md) · [Contents](../../README.md#contents)
