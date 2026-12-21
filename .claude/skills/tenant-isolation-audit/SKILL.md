---
name: tenant-isolation-audit
description: Use when a change touches multi-tenant data, Supabase RLS, D1 queries or object IDs in URLs (IDOR).
---

# tenant-isolation-audit

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

List every table and query. Check RLS enabled and forced, with check on writes, security_invoker views, pinned search_path (docs/15-supabase.md, examples/supabase). For D1, check every query filters by tenant from the session, not the request. Prove with cross-tenant tests like examples/supabase/supabase/tests/security.test.sql ('tenant A cannot read tenant B documents').

## Failure criteria

Any query without a tenant scope, or any table without a cross-tenant test, fails.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
