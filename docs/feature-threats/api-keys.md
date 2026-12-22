# API keys

API keys are long-lived passwords for programs. They end up in CI variables, Zapier steps, laptops, screenshots and Git history. Design for the day one leaks: you want to know which key it was, what it could do, when it was last used, and to kill it in one click without breaking every other integration.

## What goes wrong

- **Keys leak through code.** Toyota disclosed in October 2022 that a contractor had pushed part of the T-Connect site's source code, including an access key to a data server, to a public GitHub repository, where it stayed for almost five years; 296,019 customers' email addresses and customer numbers were exposed ([TechCrunch](https://techcrunch.com/2022/10/12/toyota-customer-email-addresses-exposed/), [GitGuardian](https://blog.gitguardian.com/toyota-accidently-exposed-a-secret-key-publicly-on-github-for-five-years/)). In 2016, attackers used a cloud access key that an Uber engineer had posted to a private GitHub repository to download rider and driver data (described in the US FTC's 2018 revised complaint against Uber); Uber's own November 2017 disclosure put the total at about 57 million users worldwide.
- **Keys are stored like data, not like secrets.** If your database holds the full key, a read-only SQL injection or a leaked backup hands every customer's integration to the attacker. A key table is a password table.
- **One key can do everything.** A key created for a read-only dashboard can also delete records, because the product has only one kind of key.
- **Nobody can tell which key leaked.** Keys without a visible prefix or name can't be matched to the integration that leaked them, so the only fix is rotating everything.
- **Secret scanners can't find them.** GitHub's secret scanning and push protection match known key formats. A random string with no recognisable prefix won't be caught, and its owner won't be told.

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Database or backup leak exposes working keys | Store only SHA-256 of a 256-bit random secret; a fast hash is fine for high-entropy secrets (passwords need a slow KDF) | Existing: `examples/worker/test/features.test.ts`: *shows the key once and stores only a hash of its secret* |
| Key shown again later (support, UI, logs) | Return the full key once, at creation; lists show only the prefix | Existing: *shows the key once and stores only a hash of its secret* |
| Guessing or timing attacks on the secret | 256-bit secret; constant-time comparison of hashes | Existing: *accepts the right key and rejects wrong, malformed and unknown keys alike*; `examples/worker/test/security.test.ts`: *compares in constant time* |
| Error messages reveal which keys exist | Unknown, wrong, malformed, revoked and expired keys all get the same 401 | Existing: *accepts the right key and rejects wrong, malformed and unknown keys alike*; *stops working once revoked or expired, and only its own tenant can revoke it* |
| Over-powered keys | Scopes from an allowlist, checked per endpoint; a valid key without the scope gets 403 | Existing: *enforces scopes and refuses scopes outside the allowlist* |
| Leaked key keeps working | One-click revoke; optional expiry | Existing: *stops working once revoked or expired, and only its own tenant can revoke it* |
| A member (or a user of another tenant) mints or revokes the tenant's keys | `createApiKey` and `revokeApiKey` check the actor's role in `memberships`: admin or owner only, the same rule as invites | New: *only a tenant admin or owner can create or revoke a key* |
| Tenant A revokes or uses tenant B's key | Keys belong to one tenant; revoke is scoped by tenant; every query the key makes is scoped by the key's tenant | Existing: *stops working once revoked or expired, and only its own tenant can revoke it* |
| Leak goes unnoticed | `last_used_at` shown in the UI; failed attempts don't count as use | Existing: *records when a key was last used, at most once a minute* |
| No trail of who created or revoked a key | Audit rows without the secret | Existing: *writes key creation and revocation to the audit log without the secret* |
| Leaked key not caught by scanners | A fixed, distinctive prefix (`smp_` in the example); consider joining GitHub's secret scanning partner program once you have users | Existing (format): *shows the key once and stores only a hash of its secret* asserts the format |
| Brute force against the key endpoint | Rate limit failed key checks per IP | Write this test: 20 requests with wrong keys from one IP; the 21st gets 429 even with a valid key from that IP for the rest of the window |
| An intruder tries keys found on your systems | Plant a canary key and alert on any use | Existing: `examples/worker/test/advanced.test.ts`: *raises the alert when the canary key is used as a Bearer token* |

## Minimal secure implementation

### Cloudflare Workers + D1

[`examples/worker/src/api-keys.ts`](../../examples/worker/src/api-keys.ts) with the `api_keys` table in [`0004_features.sql`](../../examples/worker/migrations/0004_features.sql). In a route:

```ts
// GET /api/v1/contacts   Authorization: Bearer smp_...
const check = await verifyApiKey(env, presentedKey(req), "subscribers:read");
if (!check.ok) return json({ error: check.error }, check.status);
const rows = await env.DB.prepare("SELECT id, email FROM contacts WHERE tenant_id = ?1 LIMIT 100").bind(check.tenantId).all();
```

`presentedKey()` comes from [`honeytoken.ts`](../../examples/worker/src/honeytoken.ts), and the canary check already runs before every route. Create and revoke keys only from a signed-in session with CSRF, by an admin of the tenant.

### Supabase + Next.js

Don't hand out Supabase's own keys: the service-role key bypasses RLS, and the anon key is public by design. Issue your own keys:

- An `api_keys` table in a schema the API doesn't expose, with RLS forced and no policies for `anon` or `authenticated` (they never touch it).
- A Route Handler verifies the key (same format and hashing as `api-keys.ts`, Node's `crypto.timingSafeEqual` on equal-length buffers), then queries with a server-side client **scoped to the key's tenant in every query**. Because the service role bypasses RLS, the tenant filter is the only isolation; a safer option is a `SECURITY DEFINER` function per endpoint that takes the tenant from the verified key and applies the filter itself.
- Keys created in a Server Action, shown once in the response, never logged.

## Checklist

- [ ] Prefix + random secret; only a hash stored; shown once
- [ ] Constant-time comparison; one 401 for every kind of bad key
- [ ] Scopes from an allowlist, checked per endpoint
- [ ] Tenant-bound; every query uses the key's tenant
- [ ] Revoke in one click; optional expiry; `last_used_at` visible
- [ ] Created and revoked only by tenant admins, with CSRF, audited
- [ ] Failed checks rate-limited; a canary key planted
- [ ] A recognisable prefix so leaks can be scanned for

---

[← Payments](payments.md) · [Feature threats](README.md) · [Admin panel →](admin-panel.md) · [Contents](../../README.md#contents)
