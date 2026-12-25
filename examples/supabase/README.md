# Supabase example: secure multi-tenant Postgres

A migration and a pgTAP test suite that show the [chapter 15](../../docs/15-supabase.md) patterns working, tested in CI against a real local Supabase Postgres.

| What | Where |
|---|---|
| RLS **enabled and forced** on every table, per-tenant read policies, no spoofed authors | [`migrations/…_secure_multitenant.sql`](supabase/migrations) |
| Restrictive deny-all safety net on staff-only tables | same |
| `SECURITY DEFINER` helpers with a pinned `search_path`, `EXECUTE` revoked from `PUBLIC` | same |
| Null-safe JWT parsing (empty claims deny, never error) | `app.uid()` |
| `security_invoker` views | `v_documents` |
| Least-privilege grants (no TRUNCATE/TRIGGER/REFERENCES for browser roles) | end of the migration |
| Database-level rate limit that holds even if the API is bypassed | trigger calling `app.hit_documents_rate_limit()` (no arguments, quota fixed on the server); the generic `app.hit_rate_limit()` is owner-only, rejects bad windows, quotas and unknown scopes, and deletes the caller's expired windows |
| Append-only audit trail written by triggers | `audit_log` |
| Clean-up scheduled with pg_cron: the global rate-limit purge and pg_cron's own run history | [`migrations/…_schedule_purges.sql`](supabase/migrations/20261225000001_schedule_purges.sql) |
| 51 assertions: isolation, spoofing, rate limit, a data-driven grants audit, and catalog checks that fail if a future table/view/function breaks the rules | [`tests/security.test.sql`](supabase/tests/security.test.sql) |

```bash
supabase db start   # needs Docker
supabase test db
```

[`scripts/test-fresh-db.mjs`](scripts/test-fresh-db.mjs) runs the same suite in a throwaway database on a local Postgres (no Docker, pg_cron stubbed). The mutation harness uses it; `supabase test db` is the authoritative run.
