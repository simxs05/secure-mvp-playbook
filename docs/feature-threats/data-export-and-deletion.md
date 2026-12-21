# Data export and account deletion

GDPR gives people the right to a copy of their data (Article 15), to take it elsewhere (Article 20) and to have it erased (Article 17), with a one-month deadline. The export button is a "download everything about this person" feature, so it must be at least as well protected as the login. The delete button has to actually delete.

## What goes wrong

- **Exports go to whoever asks.** At Black Hat USA 2019, James Pavur described sending GDPR access requests in his fiancée's name, with her consent, to about 150 companies. According to The Register's coverage, 24% accepted just an email address and phone number as proof of identity, and some returned sensitive data such as a social security number ([The Register](https://www.theregister.com/2019/08/09/gdpr_identity_thief), [paper](https://arxiv.org/abs/1912.00731)). Some companies also deleted her account on receiving the request, a denial of service he had not intended.
- **The export contains someone else's data.** In 2018 a German Amazon customer who asked for his data received about 1,700 Alexa voice recordings of a different person, as reported by the magazine c't. Amazon called it a human error. An export query that isn't strictly scoped to one person is a breach with a download button.
- **The spreadsheet runs code.** If a user-controlled field starts with `=`, `+`, `-` or `@`, a CSV export opened in a spreadsheet can evaluate it as a formula (CSV or formula injection, documented by OWASP). This is an attack class, not a single incident.
- **Delete means "hidden".** A `deleted_at` flag, an auth user that still exists, files left in storage, a contact still in the email provider, and backups kept forever. A pattern seen in privacy complaints rather than one named incident; regulators expect erasure across systems, with backups rolling off on a stated schedule.

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Export requested by an impersonator | Self-service export only from a signed-in session (with recent re-authentication); delivered to the account's verified email, never to an address in the request | Write this test: an export request carrying `{"email":"other@example.com"}` sends nothing to that address; the outbox has one message, to the account email |
| Export triggered cross-site or by a stolen session | Session + CSRF; audit row | Existing: `examples/worker/test/app.test.ts`: *requires a session and a valid CSRF token for state-changing actions* (the admin export route) |
| Export includes other users' rows | Every export query filtered by the requester's ID, under RLS on Supabase | Existing (pattern): `examples/supabase/supabase/tests/security.test.sql` (pgTAP): *tenant A cannot read tenant B documents*. Write this test: user A's export contains no row whose `user_id` is B, with B's data seeded first |
| Export file reachable by others or forever | Private storage, random name, link expires (24 hours or less), single download if possible | Write this test: the export link returns 404 after its expiry and its object key is not derived from the user ID |
| Formula injection in CSV exports | Prefix cells starting with `=`, `+`, `-`, `@`, tab or carriage return with a `'`; or export JSON | Write this test: a name `=HYPERLINK("https://x.example","y")` is exported as `'=HYPERLINK(...)` |
| Export used to scrape at scale | Rate-limit exports per user and alert on bulk exports | Existing (limiter): `examples/worker/test/app.test.ts`: *rate limit windows reset*. Write this test: a second export within an hour returns 429 |
| Deleted user's data survives in encrypted fields and backups | Per-user data keys; deleting the key makes every copy unreadable (crypto-shredding) | Existing: `examples/worker/test/advanced.test.ts`: *makes data unreadable after shredding and records the shredding* |
| Deletion misses tables or systems | One deletion routine that covers every table, storage prefix, the auth user and processors, run in a transaction where possible | Write this test: seed one user in every table, run the deletion, and assert `COUNT(*) = 0` for that user ID in each table listed in your data inventory |
| Deleted user stays signed in | End all sessions and revoke API keys on deletion | Existing (building blocks): `examples/worker/test/app.test.ts`: *signs out everywhere*; `examples/worker/test/features.test.ts`: *stops working once revoked or expired, and only its own tenant can revoke it*. Write this test: after deletion, the old session cookie gets 401 |
| Re-mailing an erased person | Keep a hashed suppression entry, not the address | Existing (suppression): `examples/worker/test/app.test.ts`: *never re-mails an address that complained*; *stores no raw email in rate-limit keys* |
| Accidental or malicious deletion | Confirmation by re-authentication, a short grace period, email to the account address | Write this test: a delete request without a fresh re-authentication returns 403; with one, the account is scheduled, not erased, until the grace period ends |
| No proof the request was handled | Audit rows for request and completion, without the deleted data | Existing: `examples/worker/test/advanced.test.ts`: *makes data unreadable after shredding and records the shredding* (asserts the `user.shredded` audit row) |

## Minimal secure implementation

### Cloudflare Workers + D1

```ts
// POST /api/account/delete   (session + CSRF + recent re-auth)
await env.DB.batch([
  env.DB.prepare("DELETE FROM documents WHERE user_id = ?1").bind(userId),
  env.DB.prepare("DELETE FROM memberships WHERE user_id = ?1").bind(userId),
  env.DB.prepare("UPDATE api_keys SET revoked_at = ?2 WHERE created_by = ?1 AND revoked_at IS NULL").bind(userId, Date.now()),
  env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(userId),
]);
await shredUser(env, userId, userId);          // crypto-shred.ts: encrypted fields and backups become unreadable
// then: delete storage objects under the user's prefix, remove the contact at the email provider,
// and add a hashed suppression entry if the person must never be mailed again.
```

[`crypto-shred.ts`](../../examples/worker/src/crypto-shred.ts) and [chapter 22 §1](../22-advanced-techniques.md#1-crypto-shredding-erase-a-user-by-destroying-one-key) explain why the key, not the rows, is what makes backups safe.

### Supabase + Next.js

- Export in a Server Action with the user's session client, so RLS scopes every query; write JSON to a private bucket under a random name and email a signed URL with a short expiry to the account's address.
- Delete with `on delete cascade` from your tables to `auth.users`, then call `auth.admin.deleteUser(id)` from a server-only service-role client, and delete the user's storage prefix (Storage objects are not removed by a database cascade).
- Keep invoices where the law requires it, detached from the deleted profile.

More in [chapter 10](../10-privacy-and-gdpr.md) and [chapter 19](../19-more-attack-surfaces.md#account-deletion-and-data-export-gdpr-arts-15-17-20).

## Checklist

- [ ] Export only from a signed-in, recently re-authenticated session; delivered to the verified account email
- [ ] Every export query scoped to the requester; tested with a second user's data present
- [ ] Export files private, randomly named, short-lived
- [ ] CSV cells escaped against formulas, or JSON only
- [ ] Exports rate-limited and audited
- [ ] Deletion covers every table, storage, the auth user and processors; tested per table
- [ ] Sessions and API keys revoked on deletion
- [ ] Per-user encryption keys or a stated backup retention, so backups stop holding the data
- [ ] Hashed suppression entry instead of the address
- [ ] Request and completion audited without the deleted data

---

[← AI chat](ai-chat.md) · [Feature threats](README.md) · [Contents](../../README.md#contents)
