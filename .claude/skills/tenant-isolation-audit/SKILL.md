---
name: tenant-isolation-audit
description: Use when a change touches multi-tenant data, Supabase RLS policies, grants, views or functions, D1 or SQL queries, or object IDs in URLs and request bodies (IDOR). Also use when asked "can one customer see another customer's data". Proves isolation with cross-tenant tests, not by reading policies alone.
---

# tenant-isolation-audit

Follow [AGENTS.md](../../../AGENTS.md) section 5. Background: [chapter 15](../../../docs/15-supabase.md), sections 1 to 3 and 9.

## Inputs

- The tables, queries or routes in scope (or "all").
- How the tenant is derived: JWT claim, membership table, session row.

## Files to inspect

- In the target project: every migration, every RLS policy, every `grant`, every view and function, and every query in server code.
- Reference implementation: [`examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql`](../../../examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql) and [`20261221000001_grants_hardening.sql`](../../../examples/supabase/supabase/migrations/20261221000001_grants_hardening.sql).
- Reference tests: [`examples/supabase/supabase/tests/security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql).
- For Workers + D1: [`examples/worker/src/index.ts`](../../../examples/worker/src/index.ts) and [`examples/worker/migrations/`](../../../examples/worker/migrations).
- [`docs/21-advanced-platforms.md`](../../../docs/21-advanced-platforms.md) if a custom JWT claims hook or MFA-in-RLS is used.

## Threats to consider

- Table without RLS, or RLS enabled but not forced (owner bypass).
- Policy with `using` but no `with check` on insert or update (write into another tenant).
- Tenant taken from the request body or URL instead of the session or JWT.
- Views that run as their owner (no `security_invoker = true`), so RLS is skipped.
- `security definer` functions without a pinned `search_path`, or executable by `anon`.
- Grants wider than policies: `anon` or `PUBLIC` holding table, column, sequence or function privileges; `TRUNCATE` granted to `authenticated`.
- Storage buckets public by default, or object paths not prefixed by tenant.
- Service-role key used for user requests, which bypasses RLS entirely.
- Empty or missing JWT claims returning rows or raising errors that leak data.

## Steps

1. List every table and view with: RLS enabled, RLS forced, policies per command, tenant column.
2. List every function with: definer or invoker, `search_path`, who can execute it.
3. List every server query with: where the tenant filter comes from.
4. Mark each item pass, fail or unverified with `file:line`.
5. For each table, confirm a cross-tenant read test and, if writable, a cross-tenant write test. Write the missing ones, run them and confirm they fail before any fix.
6. Fix, re-run, report.

## Tests to write and run

Model on these pgTAP tests in [`security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql) (titles verified):

- `tenant A cannot read tenant B documents`
- `cannot write into another tenant`
- `cannot spoof another author`
- `security_invoker view still applies RLS`
- `empty JWT claims see nothing and do not error`
- `RLS is enabled on every table in public and app`
- `RLS is forced on every table in public and app`
- `every SECURITY DEFINER function pins search_path`
- `anon and PUBLIC hold no privileges on any table, view or sequence`
- `authenticated can execute only the allow-listed functions`
- `default privileges give anon and authenticated nothing on future objects`

Run `supabase db start` then `supabase test db` (needs Docker). For D1, add an integration test in the style of [`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts) that calls the route as tenant A with an ID owned by tenant B and expects 404 or 403, and run `npm test` in `examples/worker`.

## Failure criteria

- Any query without a tenant scope derived from the session fails.
- Any tenant table without a cross-tenant test fails.
- Any `anon` grant that is not explicitly justified fails.
- "The policy looks right" without a test is unverified, not pass.

## Report format

```
## Tenant isolation audit: <scope>
| Object (table/view/function/query) | RLS on | Forced | Write check | Tenant source | Cross-tenant test | Status | Evidence (file:line) |
|---|---|---|---|---|---|---|---|

Tests run: <command> -> <pass>/<fail>
Not inspected:
```

End with the Security report block from AGENTS.md section 5.
