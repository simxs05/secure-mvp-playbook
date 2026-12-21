# Admin panel and support tools

The admin panel can read and change every customer's data, so it is the most valuable target you have. It is also the code that gets the least review, because "only we use it".

## What goes wrong

- **Attackers go after the people who have the admin tool.** In July 2020, attackers phoned Twitter employees, posed as the IT help desk, collected credentials through a fake VPN login page, and used Twitter's internal account tools to take over high-profile accounts and post a cryptocurrency scam. The New York State Department of Financial Services' October 2020 report on the incident counts 130 compromised accounts and notes that over 1,000 Twitter employees still had access to those internal tools.
- **Support systems hold live credentials.** In October 2023 Okta disclosed that an attacker had used a service account to get into its customer support case system and access files tied to 134 customers. Some were HAR files, which contained session tokens; the attacker used them to hijack sessions at five customers ([Okta's root-cause post](https://sec.okta.com/articles/2023/11/unauthorized-access-oktas-support-case-management-system-root-cause/)). Anything customers upload for support is part of your attack surface.
- **The panel skips the product's checks.** A pattern rather than one incident: the admin API runs with the database's superuser or service-role key, so RLS, tenant filters and rate limits that protect the product don't apply, and a single missing role check opens everything.
- **"Hidden" admin routes.** `/admin` protected only by not being linked, or by a client-side check, is found by scanners within days; that's why this repo's honeytokens include `/wp-admin` and friends.

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Admin route reachable without a session | Server-side session check on every admin route; deny by default | Existing: `examples/worker/test/app.test.ts`: *requires a session and a valid CSRF token for state-changing actions*; `examples/vercel/test/vercel.test.ts`: *classifies machine, public and protected paths* |
| Cross-site request makes an admin act (CSRF) | Fetch Metadata, Origin fallback and a per-session token | Existing: `examples/worker/test/security.test.ts`: *blocks cross-site requests even with a token*; *falls back to Origin when Fetch Metadata is missing*; `examples/worker/test/property.test.ts`: *rejects every state-changing request from another origin, whatever the token* |
| Stolen admin session reused for hours | 30-minute idle and 8-hour absolute timeout, enforced on the server | Existing: `examples/worker/test/app.test.ts`: *expires idle and too-old sessions* |
| Phished admin password | No passwords: magic links or passkeys, plus MFA on the identity provider | Existing (magic link): *uses each magic link once and sets a hardened cookie*. Write this test if you add MFA: a session without a verified second factor gets 403 on admin routes |
| Credential stuffing on the admin login | Bot check, per-IP and per-email limits, same answer for unknown emails | Existing: *limits sign-in emails per address across many IPs*; *answers the same for unknown emails and sends nothing* |
| Support staff can do everything | Roles inside the admin panel (read-only support, billing, owner); each action checks its role on the server | Write this test: a `support` role calling a refund or delete action gets 403 and an `authz.denied` log line |
| Insider or attacker edits history to hide actions | Append-only, hash-chained audit log; chain verified on a schedule | Existing: `examples/worker/test/advanced.test.ts`: *detects an edited row*; *detects a deleted middle row*; `examples/worker/test/observability.test.ts`: *the scheduled check alerts when the audit chain is broken* |
| Admin actions not attributable | Every admin action writes an audit row with actor and a keyed IP hash | Existing: *requires a session and a valid CSRF token for state-changing actions* (asserts the `login` and `export_subscribers` audit rows) |
| Probing for hidden admin paths | Decoy paths that alert; real admin on a separate, access-controlled host if possible | Existing: `examples/worker/test/advanced.test.ts`: *answers a decoy path with a normal 404 and logs a hashed IP* |
| Failed admin access goes unnoticed | Log every denied request, redacted | Existing: `examples/worker/test/observability.test.ts`: *logs failed sign-ins and denied admin requests without the token or session* |
| Staff browse customer data at will ("support impersonation") | Impersonation needs the customer's consent or a ticket reference, is time-limited, shows a banner and is audited | Write this test: starting an impersonation without a ticket ID returns 400; with one, it writes an audit row and the impersonated session expires after 15 minutes |
| Bulk export by a compromised admin | Exports return the minimum, are rate-limited and audited, and alert above a size | Write this test: the third export in an hour returns 429 and raises one alert |

## Minimal secure implementation

### Cloudflare Workers + D1

The admin routes in [`examples/worker/src/index.ts`](../../examples/worker/src/index.ts) show the shape: `readSession()` then `checkCsrf()` then the action then `audit()`. Put the admin UI on its own hostname behind Cloudflare Access (an identity-aware proxy with MFA) as an outer layer, and keep the in-app checks anyway, because Access protects the hostname, not each action. Add a role check right after the session check:

```ts
const session = await readSession(env.DB, req);
if (!session) return denied(req, 401);
if (!checkCsrf(req, env.APP_ORIGIN, session.csrf)) return denied(req, 403);
const role = await env.DB.prepare("SELECT role FROM admins WHERE id = ?1").bind(session.userId).first<string>("role");
if (role !== "owner" && role !== "billing") return denied(req, 403);
```

### Supabase + Next.js

- Staff are ordinary Supabase users with a row in a `staff` table, and staff access goes through RLS policies that check that table, or through `SECURITY DEFINER` functions with their own role checks. Avoid a panel that simply uses the service-role key.
- The admin area is a separate route group checked in middleware **and** in every Server Action and Route Handler (middleware is a gate, not the lock: [chapter 16 §3](../16-vercel.md#3-middleware-is-a-gate-not-the-lock)).
- Require MFA for staff (an `aal2` check on the JWT's `aal` claim in RLS, [chapter 21 §2](../21-advanced-platforms.md)).
- The pgTAP test *staff-only table is not readable* in `examples/supabase/supabase/tests/security.test.sql` is the template for "customers can't read staff data".

## Checklist

- [ ] Every admin route checks session, CSRF and role on the server
- [ ] Staff sign in without passwords or with MFA; short sessions
- [ ] Roles inside the panel; support is read-only by default
- [ ] No service-role or superuser shortcut that skips tenant checks
- [ ] Every action audited in a tamper-evident log; denied attempts logged
- [ ] Impersonation needs a reason, is time-limited, visible and audited
- [ ] Exports minimal, rate-limited, alerting
- [ ] Support uploads (HAR files, screenshots) treated as secrets; tell customers to sanitise HAR files

---

[← API keys](api-keys.md) · [Feature threats](README.md) · [AI chat →](ai-chat.md) · [Contents](../../README.md#contents)
