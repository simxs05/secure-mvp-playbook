---
applyTo: "**/*.sql,**/migrations/**,**/supabase/**"
---

# Database and RLS

Follow `AGENTS.md` section 5 and `docs/15-supabase.md`. Reference: `examples/supabase/supabase/migrations/` and `examples/supabase/supabase/tests/security.test.sql`.

- Every table: RLS enabled **and** forced. Insert and update policies need `with check`.
- The tenant comes from the JWT or session, never from the request.
- Views use `security_invoker = true`. `security definer` functions pin `search_path = ''` and are not executable by `anon` or `PUBLIC`.
- Revoke `anon` and `PUBLIC` privileges by default, including default privileges for future objects.
- Every new table gets cross-tenant read and write tests, modelled on `tenant A cannot read tenant B documents` and `cannot write into another tenant`. Run `supabase test db`.
- Migrations are additive first; destructive changes ship later.
