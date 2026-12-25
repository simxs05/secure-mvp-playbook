# 04 · Sessions and login

## What goes wrong

- **Session theft:** a session ID leaks through a log line, a URL, an analytics script or a database dump, and the attacker uses it directly.
- **Session fixation:** the attacker plants a known session ID in the victim's browser before login; after login, that ID is now authenticated.
- **Forever sessions:** an admin logged in on a shared laptop months ago is still logged in.
- **Account enumeration:** the login form says "no account with that email", which tells an attacker which emails to target. The quieter version: the text is identical, but only real accounts trigger an email, so a provider outage answers `500` for them and `202` for everyone else, or the reply just takes longer because of the extra database writes and the email call. The example looks up the address, writes and sends after the response (`afterResponse()` in [`src/index.ts`](../examples/worker/src/index.ts)) and tests both.

## The decisions

### Opaque session IDs, stored as hashes

The cookie holds 256 random bits. The database stores only `SHA-256(id)`. If the sessions table leaks, the hashes cannot be replayed as cookies. No JWTs for admin sessions: an opaque ID can be revoked instantly by deleting a row, a signed token cannot be revoked before it expires.

### The `__Host-` cookie

```
Set-Cookie: __Host-sid=<id>; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800
```

- `__Host-` forces `Secure`, `Path=/` and no `Domain`, so a compromised subdomain cannot set or overwrite it.
- `HttpOnly` keeps it away from JavaScript, so an XSS bug cannot read it.
- `SameSite=Strict` stops the browser from sending it on cross-site requests.

### Two timeouts, enforced on the server

- **Idle timeout, 30 minutes:** OWASP suggests 15 to 30 minutes for most applications.
- **Absolute timeout, 8 hours:** a full working day, then sign in again.

Both are checked on every request against the database, not trusted from the cookie's `Max-Age`.

### A new session on every login

A fresh ID is created when the magic link is verified, so any ID that existed before login is useless (no fixation).

### Magic links instead of passwords for small admin teams

A magic link is a single-use token with a 10-minute expiry (the most ASVS 5.0 allows for out-of-band sign-in requests), stored as a hash. Use is **atomic**: one `UPDATE ... WHERE used_at IS NULL ... RETURNING` statement marks it used, so two simultaneous clicks cannot both succeed. The request endpoint answers the same way whether or not the email belongs to an admin, so it cannot be used to discover admin addresses.

**Email link scanners.** Outlook Safe Links, Gmail, Proofpoint and Mimecast open links in emails before the person does. If a `GET` consumes the token, the scanner signs in (and throws the session away), and the real person gets "link expired". So the link opens a small page with a button, and only the `POST` from that button consumes the token. The same applies to double opt-in confirmations (chapter 07). Rate-limit sign-in emails per address as well as per IP, so nobody can flood an inbox from many IPs. **Trade-off:** someone who knows an admin's address can use up that address's budget (3 an hour in the example) and delay the admin's next sign-in by up to an hour. Each request they make still sends the link only to the admin's inbox, and the newest one works for 10 minutes, so an admin can sign in with the latest email they received. If that delay matters, keep a second admin, or give admins a passkey so the email path is a fallback.

If you do use passwords: a slow key-derivation function with a per-user salt, the work factor stored with the hash so it can be raised later, a minimum length, and a check against known-breached passwords.

### Sign out everywhere

A button that deletes every session for the user. Call the same function on password reset, lockout and privilege changes.

## In this repo

- [`src/session.ts`](../examples/worker/src/session.ts): `createSession`, `readSession` (idle + absolute), `revokeAllSessions`, `sessionCookie`.
- [`src/index.ts`](../examples/worker/src/index.ts): `magicLink()` and `verifyMagicLink()`.
- Tests in [`test/app.test.ts`](../examples/worker/test/app.test.ts):
  - *uses each magic link once and sets a hardened cookie*
  - *answers the same for unknown emails and sends nothing*
  - *expires idle and too-old sessions*
  - *signs out everywhere*
- Tests in [`test/security.test.ts`](../examples/worker/test/security.test.ts): *uses the __Host- prefix and strict flags*.

## Common mistakes

- Putting the session ID or a magic-link token in logs ("request to /verify?token=..."). Redact query strings for auth routes.
- Checking `used_at` and then updating it in two statements (race condition).
- Long-lived JWTs in `localStorage` for admin panels.

## Checklist

- [ ] Opaque IDs, hashed at rest, `__Host-` cookie with `Secure; HttpOnly; SameSite=Strict`
- [ ] Idle and absolute timeouts enforced server-side
- [ ] New session on login; sign out everywhere exists
- [ ] Single-use, short-lived, hashed login links; atomic consumption
- [ ] Same response for known and unknown emails

---

[← Accounts and 2FA](03-accounts-and-2fa.md) · [Contents](../README.md#contents) · [CSRF and security headers →](05-csrf-and-headers.md)
