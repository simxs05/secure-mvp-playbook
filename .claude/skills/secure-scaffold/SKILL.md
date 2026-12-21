---
name: secure-scaffold
description: Use when starting a new project, or adding the security baseline to an empty or very young one, on Supabase + Next.js on Vercel or on Cloudflare Workers + D1. Wires in the playbook's defaults (security headers and CSP, sessions, CSRF, RLS forced and tested, env validation, rate limits, cost cap, secret scanning, CI) with their tests, before any product feature is built.
---

# secure-scaffold

Follow [AGENTS.md](../../../AGENTS.md) section 5. Verify current versions of Next.js, Supabase CLI, Wrangler and every package against their official changelogs and advisories before installing (AGENTS.md section 1). Copy patterns and their tests; do not copy blindly.

## Inputs

- Stack: **A** Supabase + Next.js on Vercel, or **B** Cloudflare Workers + D1 (static site plus small API), or both.
- Multi-tenant or single-tenant; who signs in (users, admins only, nobody).
- Paid APIs the product will call (AI, email, SMS), and a daily budget.
- The production domain, if known.

## Files to inspect

Copy from these, with their tests:

| Default | Stack A (Vercel + Supabase) | Stack B (Worker + D1) |
|---|---|---|
| Headers and CSP | [`examples/vercel/lib/security-headers.ts`](../../../examples/vercel/lib/security-headers.ts), [`middleware.ts`](../../../examples/vercel/middleware.ts), [`next.config.ts`](../../../examples/vercel/next.config.ts) | [`examples/worker/src/headers.ts`](../../../examples/worker/src/headers.ts), [`templates/_headers`](../../../templates/_headers) for static assets |
| Route protection | [`examples/vercel/lib/route-policy.ts`](../../../examples/vercel/lib/route-policy.ts) | routing in [`examples/worker/src/index.ts`](../../../examples/worker/src/index.ts) |
| Sessions and CSRF | Supabase Auth ([chapter 15](../../../docs/15-supabase.md) section 4) | [`session.ts`](../../../examples/worker/src/session.ts), [`csrf.ts`](../../../examples/worker/src/csrf.ts) |
| Database isolation | [`20261220000001_secure_multitenant.sql`](../../../examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql), [`20261221000001_grants_hardening.sql`](../../../examples/supabase/supabase/migrations/20261221000001_grants_hardening.sql) | [`examples/worker/migrations/`](../../../examples/worker/migrations) |
| Env validation | [`examples/vercel/lib/env.ts`](../../../examples/vercel/lib/env.ts), [`.env.example`](../../../examples/vercel/.env.example) | [`examples/worker/src/env.ts`](../../../examples/worker/src/env.ts), [`.dev.vars.example`](../../../examples/worker/.dev.vars.example) |
| Rate limits | DB-level limit in the Supabase migration | [`rate-limit.ts`](../../../examples/worker/src/rate-limit.ts), [`turnstile.ts`](../../../examples/worker/src/turnstile.ts) |
| Cost cap | port [`cost-cap.ts`](../../../examples/worker/src/cost-cap.ts) to a Postgres table | [`cost-cap.ts`](../../../examples/worker/src/cost-cap.ts) |
| Cron auth | [`examples/vercel/lib/cron-auth.ts`](../../../examples/vercel/lib/cron-auth.ts) | `scheduled` handler in [`wrangler.toml`](../../../examples/worker/wrangler.toml) |
| Bundle secret scan | [`examples/vercel/scripts/check-client-bundle.mjs`](../../../examples/vercel/scripts/check-client-bundle.mjs) | not needed (no client bundle in the example) |
| Logs and alerts | port [`observability.ts`](../../../examples/worker/src/observability.ts) | [`observability.ts`](../../../examples/worker/src/observability.ts) |

Both stacks: [`.pre-commit-config.yaml`](../../../.pre-commit-config.yaml) and [`.gitleaks.toml`](../../../.gitleaks.toml) for secret scanning, [`.github/workflows/`](../../../.github/workflows) for CI, [`.github/dependabot.yml`](../../../.github/dependabot.yml), [`templates/SECURITY.md`](../../../templates/SECURITY.md), [`templates/security.txt`](../../../templates/security.txt), [`templates/INCIDENT-RESPONSE.md`](../../../templates/INCIDENT-RESPONSE.md). Read [chapter 02](../../../docs/02-scope-and-stack.md), [16](../../../docs/16-vercel.md) and the [launch checklist](../../../checklists/launch-checklist.md).

## Threats to consider

- Secrets committed on day one, or exposed through `NEXT_PUBLIC_`.
- Tables created without RLS, or with default grants to `anon`.
- No CSP from the start, so inline scripts pile up and it never gets enforced.
- Public forms without bot checks or rate limits becoming spam cannons.
- Paid API calls with no budget (bill shock).
- Mock or dev mode reachable in production.
- CI actions on tags instead of SHAs; no lockfile.

## Steps

1. Confirm the stack and inputs with the user. Ask before creating any cloud resource, buying a domain or adding a paid service.
2. Initialise the project with the platform's official CLI at a verified current version. Commit the lockfile.
3. Add secret scanning first: `.gitignore` for `.env*` and `.dev.vars`, gitleaks pre-commit hook, gitleaks CI job.
4. Add env validation that fails loudly and names the missing variable; add `.env.example` with placeholders only.
5. Add security headers and an enforced CSP (nonce for Next.js; strict `default-src 'self'` for a Worker).
6. Add route protection (allow-list of public paths; APIs return 401 JSON, pages redirect) and cron auth that fails closed.
7. Stack A: first migration enables and forces RLS on every table, revokes `anon` and `PUBLIC`, pins `search_path` on definer functions, uses `security_invoker` views. Stack B: hashed opaque sessions in `__Host-` cookies with idle and absolute timeouts, layered CSRF.
8. Add a rate limit and a bot check to every public form; add the cost cap before any paid call.
9. Copy the tests listed below and make them pass in the new project.
10. Add CI: tests on every PR, actions pinned to SHAs, `permissions: contents: read`, Dependabot.
11. Copy `SECURITY.md`, `security.txt` and the incident template; fill placeholders or list them for the user.

## Tests to write and run

Port these (titles verified in this repo) into the new project:

- Stack A: `sets the baseline headers`, `pins connect-src to one database host and uses a nonce`, `classifies machine, public and protected paths`, `blocks open redirects in ?next=`, `fails closed when the secret is not configured`, `fails loudly and names a missing variable`, `refuses to read server secrets through NEXT_PUBLIC_` ([`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts)); `fails on a service-role JWT and prints file:line without the key` ([`bundle-check.test.ts`](../../../examples/vercel/test/bundle-check.test.ts)); `RLS is forced on every table in public and app`, `tenant A cannot read tenant B documents`, `anon and PUBLIC hold no privileges on any table, view or sequence` ([`security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql)).
- Stack B: `uses the __Host- prefix and strict flags`, `blocks cross-site requests even with a token` ([`examples/worker/test/security.test.ts`](../../../examples/worker/test/security.test.ts)); `sends security headers on every response`, `rate limits per IP`, `requires the bot check`, `expires idle and too-old sessions`, `reserves budget atomically and fails closed at the cap`, `refuses to run in mock mode unless mock mode is explicitly allowed` ([`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts)).

Run the new project's test command and, for comparison, the example suites (`npm test` in `examples/worker`, `examples/vercel`; `supabase test db` in `examples/supabase`).

## Failure criteria

- Any table without forced RLS and a cross-tenant test fails (Stack A).
- Any secret in the repo, in `.env.example` values or under `NEXT_PUBLIC_` fails.
- CSP in report-only mode, or containing `unsafe-inline` for scripts, fails unless the user accepts it in writing.
- A public form without a rate limit, or a paid call without a cost cap, fails.
- No CI running the security tests fails.

## Report format

```
## Secure scaffold: <project> (<stack>)
| Default | File(s) added | Test(s) | Status |
|---|---|---|---|
| Secret scanning | | | |
| Env validation | | | |
| Headers + CSP | | | |
| Route protection / cron auth | | | |
| RLS / sessions + CSRF | | | |
| Rate limit + bot check | | | |
| Cost cap | | | |
| CI + Dependabot | | | |

Versions verified (package, version, source):
Placeholders the user must fill:
Tests run: <command> -> <pass>/<fail>
```

End with the Security report block from AGENTS.md section 5.
