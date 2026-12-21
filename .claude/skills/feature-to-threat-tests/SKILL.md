---
name: feature-to-threat-tests
description: Use when implementing a new feature or a feature request, before writing any feature code. Turns the feature into an attack-scenario table and adversarial tests that fail first, then guides the implementation until they pass. Use for anything that adds a route, a table, a form, a webhook, an upload, a payment, an invite, an export or a model call.
---

# feature-to-threat-tests

Follow [AGENTS.md](../../../AGENTS.md) section 5. The order is fixed: pre-analysis, threat table, failing tests, then code.

## Inputs

- The feature request in the user's words.
- The stack: Supabase + Next.js on Vercel, or Cloudflare Workers + D1, or other.
- Who may use the feature (anonymous, signed-in user, tenant admin, staff) and on whose data.

## Files to inspect

- `docs/feature-threats/README.md` (when present) and the matching feature file (team-invites, password-reset, file-uploads, payments, api-keys, admin-panel, ai-chat, data-export-and-deletion).
- The closest app-type profile in [`docs/threat-models/`](../../../docs/threat-models/README.md).
- The chapter for the surface: [07 forms](../../../docs/07-forms-and-abuse.md), [08 webhooks](../../../docs/08-webhooks.md), [09 AI](../../../docs/09-ai-features.md), [15 Supabase](../../../docs/15-supabase.md), [19 uploads, SSRF, payments, deletion](../../../docs/19-more-attack-surfaces.md).
- In the target project: the routes, tables and policies the feature touches, and the existing test folder so new tests match its style.

## Threats to consider

Every feature gets at least these rows:

- **Authentication**: unauthenticated call to the new route.
- **Authorization**: right user, wrong role (member calls an admin action).
- **Tenant scope**: user of tenant A passes an ID from tenant B (IDOR), on read and on write.
- **Input**: oversized body, wrong content type, markup or line breaks in fields, IDs that are not UUIDs.
- **Abuse and cost**: repeated calls, enumeration via different responses or timing, paid calls without a budget check.
- **Replay and idempotency**: the same token, link or webhook used twice.
- **Data exposure**: response or log contains fields the caller should not see.

Add the feature-specific rows from the feature-threats file (for example: invite token reuse, invite to an email the inviter does not control, role escalation via invite).

## Steps

1. Write the pre-analysis from AGENTS.md section 5 (assets, boundaries, authz, tenant isolation, personal data, third parties, abuse).
2. Build the table: attack scenario, what to verify, test name, control (file and chapter).
3. Write every row as a test. Run the suite and confirm each new test **fails** for the right reason (not a syntax error).
4. Implement the feature. Re-run until all new and old tests pass.
5. Never weaken or delete an existing test to make a new one pass.
6. Hand the diff to `security-diff-review`.

## Tests to write and run

Model new tests on these existing ones (titles verified in this repo):

| Pattern | Example test | File |
|---|---|---|
| Cross-tenant read | `tenant A cannot read tenant B documents` | [`examples/supabase/supabase/tests/security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql) |
| Cross-tenant write | `cannot write into another tenant` | same |
| Author spoofing | `cannot spoof another author` | same |
| Session plus CSRF on writes | `requires a session and a valid CSRF token for state-changing actions` | [`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts) |
| One-time tokens | `uses each magic link once and sets a hardened cookie` | same |
| Expiry | `rejects expired confirmation tokens` | same |
| Enumeration | `gives the same answer for new and existing emails (no enumeration)` | same |
| Rate limit | `rate limits per IP` | same |
| Budget | `reserves budget atomically and fails closed at the cap` | same |
| Concurrency | `does not overspend under concurrent reservations` | same |
| Webhook replay | `rejects replays outside the 5-minute window` | [`examples/worker/test/security.test.ts`](../../../examples/worker/test/security.test.ts) |
| Route protection | `returns JSON 401 for APIs and a redirect for pages` | [`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts) |

Run: `npm test` in `examples/worker` and `examples/vercel`, `supabase test db` in `examples/supabase` (needs Docker), or the target project's own test command.

## Failure criteria

- A feature without a negative test for authentication, authorization, tenant scope and abuse is not done.
- A test that never failed before the implementation proves nothing; say so if you could not run it first.
- Any edited or deleted existing test, invariant or gate fails the task.

## Report format

```
## Threat tests: <feature>
| Attack scenario | What to verify | Test name | Control (file / chapter) | Failed first? | Passes now? |
|---|---|---|---|---|---|

Commands run and results (pass/fail counts):
Rows without a test, and why:
```

End with the Security report block from AGENTS.md section 5.
