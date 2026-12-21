---
name: secure-existing-app
description: Use when asked to secure, harden or audit an app that already exists, especially one built fast or with an AI assistant ("vibe-coded"), on Supabase + Next.js / Vercel, Cloudflare Workers + D1 or Express. Runs tools/audit/audit.mjs on the repo, triages the findings with the human, then fixes them one small pull request at a time, each with a failing test first and a module copied from examples/. Not for a brand-new project (use secure-scaffold) or a single diff (use security-diff-review).
---

# secure-existing-app

Follow [AGENTS.md](../../../AGENTS.md) section 5 for every fix. The full workflow, with a worked example, is in [docs/26-securing-an-existing-app.md](../../../docs/26-securing-an-existing-app.md).

The audit is a heuristic first pass. It points at places to look; it does not prove anything is safe or unsafe. Every finding is confirmed by reading the code, and every fix is proven by a test.

## Inputs

- The path to the app's repository (the target). It must be a local checkout; the tool never fetches anything.
- Who uses the app, what data it holds, and whether customers share one database (ask if unknown).
- Which environments exist and which one is in production (never touch production without explicit approval).

## Files to inspect

- The audit report: `node tools/audit/audit.mjs <target>` (Markdown), plus `--json` for your own bookkeeping.
- In the target, for each finding: the flagged file and line, then the whole file and its callers.
- The chapter and the example each finding links to. The examples are the modules to copy:
  - RLS, grants, definer functions: [`examples/supabase/supabase/migrations/`](../../../examples/supabase/supabase/migrations) and [`tests/security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql).
  - Headers and CSP: [`examples/vercel/lib/security-headers.ts`](../../../examples/vercel/lib/security-headers.ts), [`examples/vercel/middleware.ts`](../../../examples/vercel/middleware.ts), [`examples/worker/src/headers.ts`](../../../examples/worker/src/headers.ts).
  - Env and secrets: [`examples/vercel/lib/env.ts`](../../../examples/vercel/lib/env.ts), [`examples/vercel/scripts/check-client-bundle.mjs`](../../../examples/vercel/scripts/check-client-bundle.mjs).
  - Webhooks: [`examples/worker/src/webhook-verify.ts`](../../../examples/worker/src/webhook-verify.ts). Sessions and cookies: [`examples/worker/src/session.ts`](../../../examples/worker/src/session.ts), [`csrf.ts`](../../../examples/worker/src/csrf.ts).
  - Abuse: [`rate-limit.ts`](../../../examples/worker/src/rate-limit.ts), [`turnstile.ts`](../../../examples/worker/src/turnstile.ts). AI spend: [`cost-cap.ts`](../../../examples/worker/src/cost-cap.ts). Uploads: [`upload.ts`](../../../examples/worker/src/upload.ts).
  - Route auth: [`examples/vercel/lib/route-policy.ts`](../../../examples/vercel/lib/route-policy.ts). CI: [`.github/workflows/`](../../../.github/workflows).
- [`docs/feature-threats/README.md`](../../../docs/feature-threats/README.md) for the feature a finding sits in (payments, uploads, AI chat, password reset).

## Threats to consider

The audit covers the common failures of fast-built apps. Confirm each, and look for its neighbours:

- Data open to everyone: Supabase tables without RLS enabled and forced, `using (true)` policies, grants to anon, the service-role key in client code.
- Leaked secrets: committed `.env` files, keys in code, secrets under `NEXT_PUBLIC_`, plain `[vars]` in wrangler config. A leaked secret is rotated, not just deleted.
- Forged input: webhooks without signature checks, SQL built from strings, raw HTML rendering, `eval`.
- Missing gates: API routes that change data without an auth check, auth routes without rate limits, cookies without HttpOnly/Secure/SameSite, CORS `*` with credentials, no CSP.
- Bill shock: model calls without `max_tokens` or a budget, uploads without size limits.
- Privacy: Google Fonts, third-party scripts, analytics before consent.
- What the audit cannot see: tenant scoping inside queries, platform settings, git history, dependencies. List these as "not checked" unless you checked them another way.

## Steps

1. **Run the audit** on the target and save the report: `node tools/audit/audit.mjs <target> > audit.md` (exit 1 means at least one high or critical finding). Also run `gitleaks git <target>` if available, because the audit does not read history.
2. **Triage with the human.** For each finding: confirm it by reading the code (mark *confirmed*, *false positive* or *needs a decision*), and order the confirmed ones: critical and high first, then anything that leaks data, then the rest. Leaked secrets come first of all: rotation does not wait for a PR.
3. **Plan small PRs.** One finding (or one tight group, such as "RLS on all tables") per pull request. Write the plan as a numbered list with the test each PR adds.
4. **For each PR, test first.** Write the test that fails because of the finding (a pgTAP test that tenant B reads zero rows, a request without a session that must get 401, a webhook with a bad signature that must get 400). Run it and show it fails for the right reason.
5. **Fix by copying the example module**, adapted to the app, until the new test and all existing tests pass. Never edit an existing test to make it pass.
6. **Re-run the audit**: the finding must be gone and no new one may appear. Run the app's suites and, if this repo's gates are installed, `node scripts/security-diff-guard.mjs`.
7. **False positives** that a human has confirmed get an `// audit: allow <rule-id> -- <reason>` comment on the flagged line (or the line above). Suppressions are listed in every report; do not add one without the human's agreement.
8. **Repeat** until no high or critical findings remain, then hand over the "not checked" list and the platform checks in [chapter 25](../../../docs/25-platform-and-runtime-checks.md) and [chapter 14](../../../docs/14-launch.md).

## Tests to write and run

- One failing-first test per fixed finding, named after the attack it stops (see the "write this test" rows in [`docs/feature-threats/`](../../../docs/feature-threats/README.md)).
- RLS fixes: the pgTAP checks `RLS is enabled on every table in public and app`, `RLS is forced on every table in public and app` and `anon and PUBLIC hold no privileges on any table, view or sequence`, adapted from [`security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql).
- Header fixes: a test like `pins connect-src to one database host and uses a nonce` ([`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts)).
- Secret fixes: the client-bundle check after `next build` and a gitleaks run on the full history.
- After every PR: `node tools/audit/audit.mjs <target>` and the app's full test suite.

## Failure criteria

- A fix without a test that failed before it. Not done.
- A finding closed by suppressing it, deleting the flagged code path's test, or weakening a check. Not done.
- A leaked secret removed from the code but not rotated. Not done: say so in the first line of the report.
- Claiming the app is secure. The audit and the tests prove only the cases they cover.

## Report format

```
## Securing <app>: <PR n of m> (<finding id>)
Audit before: <critical>/<high>/<medium>/<low>   after: <critical>/<high>/<medium>/<low>

| Finding | File:line | Status (fixed / false positive / deferred) | Test added | Example copied |
|---|---|---|---|---|

Tests run: <command> -> <pass>/<fail>
Secrets rotated: <list, or "none needed">
Not checked: <from the audit's list, plus anything else>
Next PR: <finding>
```
