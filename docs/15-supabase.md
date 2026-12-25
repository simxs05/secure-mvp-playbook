# 15 · Supabase and Postgres

Supabase gives an MVP a Postgres database, auth, storage and an auto-generated API in an afternoon. The same thing that makes it fast makes it dangerous: **the browser talks to your database directly.** Every table is one missing policy away from being public. This chapter is the hardening I apply to every Supabase project, with the incidents that taught each rule.

Example and tests: [`examples/supabase`](../examples/supabase) (migrations plus 51 pgTAP assertions, run in CI against a real local Supabase Postgres).

## The threat model in one paragraph

The `anon` key ships in your frontend bundle. Anyone can copy it and call the REST API with any filter they like, outside your UI. The only things standing between that key and your data are **Row Level Security policies, grants and function privileges**. The `service_role` key bypasses RLS entirely. So: RLS on everything, grants as small as possible, and the service role only on the server.

## 1. Row Level Security: enabled, forced, and boring

- **Enable and force RLS on every table.** `enable` turns it on for normal roles; `force` also applies it to the table owner, which catches mistakes in functions and jobs that run as the owner.
- **One small predicate, reused.** Tenant tables get a read policy like `using (app.is_member(org_id))`. If you have many tables, generate policies in a loop (`execute format(...)` over a list) so none is forgotten. One hand-written table outside the loop is exactly how a missing tenant policy reaches production.
- **Reads via policies, writes via the server or RPCs.** Start with no write policies at all. Every write policy should be a deliberate decision, and it must include `with check` (e.g. `created_by = auth.uid()`), otherwise users can insert rows into other tenants or as other users.
- **A restrictive deny-all as a safety net** on tables browsers must never touch: `create policy no_client as restrictive for all to anon, authenticated using (false) with check (false)`. Restrictive policies are ANDed, so a permissive policy added by mistake later still can't open the table.
- **Performance is security too.** Wrap row-independent helpers as `(select auth.uid())` so Postgres evaluates them once per query instead of once per row, merge overlapping permissive policies, and **index every foreign key** your policies look up. Slow policies get "temporarily" disabled.

## 2. Views and functions: where RLS quietly disappears

- **Every view is `security_invoker = true`.** By default a Postgres view runs with its owner's privileges and **skips RLS**: a view over a tenant table leaks every tenant's rows. Enforce it three ways: create views with the option, a test that fails if any view lacks it, and (optionally) a CI grep on migrations.
- **`SECURITY DEFINER` functions pin `search_path`** (`set search_path = ''` and fully-qualified names). Otherwise a caller can shadow `public.memberships` with their own object and hijack the function.
- **Revoke `EXECUTE` from `PUBLIC`.** Postgres grants it to everyone by default, and Supabase exposes functions in `public` as RPC endpoints. Revoke, then grant only to the roles that need it, and set default privileges so new functions start closed.
- **Return only safe fields.** If a role needs part of a table, give it a function that returns only allowed columns instead of opening the table, and test that forbidden keys never appear in the output.

## 3. Grants: least privilege below RLS

RLS filters rows; grants decide whether the role can touch the table at all. Both matter.

- `revoke truncate, trigger, references` from `anon` and `authenticated`. **TRUNCATE ignores RLS.**
- `alter default privileges ... revoke all on tables from anon, authenticated` so new tables start with no access and each migration grants exactly what it needs (even per column: `grant insert (org_id, title) on documents to authenticated`).
- Staff-only and server-only tables: revoked from browser roles entirely.

## 4. Auth

- **Invite-only products:** `enable_signup = false`, magic links, short JWT expiry (1 hour), auth rate limits on emails sent, sign-ins and token verifications, `double_confirm_changes = true` for email changes.
- **Redirect allow lists:** list exact origins. Include both `https://app.example.com` and `https://app.example.com/` because apps often send `location.origin` without the slash. Check the production site URL character by character; a typo (`ttps://`) breaks every login link.
- **Custom access-token hooks must never throw.** The hook runs on every sign-in and token refresh; an exception means nobody can log in. Wrap the body in `exception when others`, return the claims with the tenant claim set to `null` and log the error. A null tenant claim matches no rows, so login keeps working while data access still fails closed.
- **Parse JWT claims null-safely.** An empty `request.jwt.claims` string makes `::jsonb` throw. Use `nullif(current_setting('request.jwt.claims', true), '')::jsonb` so the result is a denial, not a 500.
- Log refused sign-ins with a **salted hash of the IP**, never the raw IP, and cap alerts (for example 10 per hour) so an attack doesn't become alert spam.
- Turn on MFA for staff accounts. It is off by default.

## 5. Keys and secrets

- **`service_role` stays on the server.** Server routes and workers hold it; browsers get only the anon/publishable key. Grep your client bundle for it in CI.
- **Encrypting secrets stored for customers** (their API keys, OAuth tokens): a strong, tested option is envelope encryption done in the server, not the database. A fresh AES-256-GCM key per write, wrapped with RSA-OAEP-256 under a public key; only the worker that uses the secret holds the private key, so the web app can **seal but never read**. Bind the ciphertext to its row with additional authenticated data (tenant and provider), so copying it onto another tenant's row fails to decrypt. Store a `key_version` for rotation, keep the table free of any client policy, and log every decryption.
- If you encrypt inside Postgres with `pgcrypto`, pin the cipher explicitly (`'cipher-algo=aes256'`), keep the key outside the database, and revoke `EXECUTE` on the encrypt/decrypt functions from browser roles.

## 6. Storage

Private buckets by default, with a file-size limit and a MIME allow list set on the bucket itself. No storage policies for `anon`; uploads go through the server and reads use **short-lived signed URLs** generated on the server.

## 7. Abuse limits in the database

Your API's rate limits don't help if someone calls the REST endpoint directly with the anon key. Add a `BEFORE INSERT` trigger that calls a rate-limit function keyed on table and user, skipping the server role. Never grant a rate-limit function that takes the scope, quota or window as arguments to browser roles: anyone could call it over `/rest/v1/rpc` with a zero window or a million made-up scopes. Keep the generic function owner-only, validate its arguments, and give `authenticated` an argument-free wrapper per scope with the quota fixed on the server (`app.hit_documents_rate_limit` in the example). Make writes **idempotent in the schema** with natural unique keys and a single write RPC per workflow, so retries can't duplicate data.

## 8. Privacy by construction

- Don't just hide personal columns in the UI: **remove them from the function or view that serves them.** A column that is never selected can't leak through a CSV export or the next screen someone builds.
- Store IPs only as salted hashes and null them out on a schedule (for example after 90 days) with a batched job.
- Record who created or changed each record. Don't backfill history with guesses.
- Database backups containing personal data stay out of git.

## 9. Testing the database itself

- Write **tenant-isolation tests in SQL** with pgTAP: seed two tenants, `set local role authenticated`, set `request.jwt.claims` to tenant A's user, assert zero rows from tenant B. Do it for every table.
- Add **catalog tests** that fail when a future change breaks the rules: any table without RLS enabled and forced, any view without `security_invoker`, any `SECURITY DEFINER` function without a pinned `search_path`, any privilege `anon` shouldn't have.
- Run them on every push: `supabase db start && supabase test db` (see this repo's CI).
- **Test locally before `db push`:** `supabase db reset` then `supabase test db`, on the same major Postgres version as production.

## 10. Hosted-platform gotchas (all seen in production)

| Symptom | Cause | Fix |
|---|---|---|
| Every read fails, even with `service_role` | Migrations applied by a CLI role, so platform default grants never ran. Bypassing RLS is not the same as having a grant | Explicit `grant select` per role; `grant all` to `service_role` in migrations |
| Every policy fails with "permission denied" | Custom helper schema without `USAGE` | `grant usage on schema app to authenticated` |
| Migration fails on hosted, works locally | `uuid-ossp` not available | Use `gen_random_uuid()` |
| 500 on every login | Auth hook threw an exception | Hook never throws (section 4) |
| A CI guard "passed" for weeks | The workflow file sat in a subfolder GitHub doesn't read | Keep workflows in `.github/workflows` at the repo root, and check they actually ran |

## 11. Moving between platforms safely

If you ever move off Supabase (cost, consolidating hosting, email limits on the built-in auth mailer), treat it like a data migration with a rollback, not a redeploy:

1. Full export of every table plus functions, policies and migrations.
2. **Row counts and SHA-256 checksums per table** compared after import.
3. A throwaway staging deployment where every record and file is checked by ID.
4. Signed-in requests compared **byte for byte** against the old host; every difference explained.
5. Re-implement every RLS rule as an explicit check in the app, and prove it with a cross-tenant "denied" test per high-risk item.
6. Cut over with a rollback command per step; keep the old project read-only for a week; check its logs to confirm nothing still calls it before deleting.

## In this repo

- [`20261220000001_secure_multitenant.sql`](../examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql) and [`tests/security.test.sql`](../examples/supabase/supabase/tests/security.test.sql): forced RLS, `security_invoker` views, pinned `search_path`, and two-tenant isolation tests.
- **Grants audit.** The SQL tests read the catalog, so a future table, column, sequence or function is checked too: *anon and PUBLIC hold no privileges on any table, view or sequence*, *authenticated holds only the intended table privileges* (and column privileges), *anon can execute no function in public or app*, *authenticated can execute only the allow-listed functions*, and *default privileges give anon and authenticated nothing on future objects*. Each failure lists the exact objects to fix.
- **What the audit found**, fixed in [`20261221000001_grants_hardening.sql`](../examples/supabase/supabase/migrations/20261221000001_grants_hardening.sql):
  - Sequences are not tables. `revoke all on all tables` leaves them alone, and hosted templates may grant browser roles rights on new sequences, such as the identity sequence behind `audit_log`. The migration revokes all sequences from `anon` and `authenticated`.
  - `alter default privileges in schema public revoke ... from ...` only undoes a per-schema grant. It does not override a global default. The migration revokes both the global and the per-schema defaults.
  - One global default can't be safely revoked: Postgres grants `EXECUTE` on every new function to `PUBLIC`. Revoking it globally would also break extension functions. So every migration that creates a function must `revoke execute ... from public` itself, and the test *anon can execute no function in public or app* fails the build when one forgets.

## Checklist

- [ ] RLS enabled **and forced** on every table; policies generated, not hand-copied
- [ ] Write policies have `with check`; restrictive deny-all on staff-only tables
- [ ] Every view `security_invoker`; every definer function pins `search_path`
- [ ] `EXECUTE` revoked from `PUBLIC`; TRUNCATE/TRIGGER/REFERENCES revoked from browser roles; default privileges closed
- [ ] `service_role` only on the server; customer secrets envelope-encrypted
- [ ] Private buckets with size/MIME limits and signed URLs
- [ ] Rate limits and idempotency enforced in the database
- [ ] pgTAP isolation + catalog tests in CI; migrations tested locally before push
- [ ] Auth: signup policy, redirect allow list, short JWTs, hook that never throws, MFA for staff

---

[← Launch](14-launch.md) · [Contents](../README.md#contents) · [Vercel →](16-vercel.md)
