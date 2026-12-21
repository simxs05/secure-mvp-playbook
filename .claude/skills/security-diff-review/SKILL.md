---
name: security-diff-review
description: Use before finishing any code change, before opening or approving a pull request, or when asked to review a diff or PR for security. Checks the diff against the 11 non-negotiables and the repo's security invariants and returns blocking and non-blocking findings with file:line. Not for a whole-codebase audit (use threat-model).
---

# security-diff-review

Follow [AGENTS.md](../../../AGENTS.md) section 5. Review the diff itself, not the author's summary of it: a summary is model output.

## Inputs

- The diff: `git diff main...HEAD`, a PR number, or a list of changed files.
- The pre-analysis written for the change, if any.

## Files to inspect

- Every changed file, in full where the change touches auth, queries, headers, env or tests.
- `security/invariants.json`: the machine-readable rules for this repo.
- [`README.md#the-11-non-negotiables`](../../../README.md#the-11-non-negotiables).
- Reference implementations to compare against: [`examples/worker/src/csrf.ts`](../../../examples/worker/src/csrf.ts), [`examples/worker/src/webhook-verify.ts`](../../../examples/worker/src/webhook-verify.ts), [`examples/worker/src/headers.ts`](../../../examples/worker/src/headers.ts), [`examples/vercel/lib/security-headers.ts`](../../../examples/vercel/lib/security-headers.ts), [`examples/vercel/lib/env.ts`](../../../examples/vercel/lib/env.ts), [`examples/supabase/supabase/migrations/`](../../../examples/supabase/supabase/migrations).
- CI and ZAP config if touched: [`.github/workflows/`](../../../.github/workflows), [`.zap/rules.tsv`](../../../.zap/rules.tsv).

## Threats to consider

Blocking unless a human explicitly accepts it:

- Removed or weakened checks: RLS disabled or not forced, `with check` dropped, CSRF bypassed, signature verification skipped, replay window widened, rate limit or budget check removed.
- Widened grants or roles: `grant ... to anon`, `security definer` without `set search_path`, views without `security_invoker`, new admin paths without a role check.
- Secrets: literal keys or tokens, secrets under `NEXT_PUBLIC_`, service-role key in client code, secrets in logs or error messages.
- CSP and headers: `unsafe-inline`, `unsafe-eval`, wildcards in `connect-src`, removed HSTS or `frame-ancestors`.
- Tests, invariants or gates edited to pass: changes under `test/`, `tests/`, `security/invariants.json`, `.zap/rules.tsv`, `scripts/security-diff-guard.mjs`, `scripts/check-invariants.mjs`, `scripts/security-mutants.json` (a mutant deleted or weakened instead of adding the missing test), or workflow files that skip a job.
- New third-party hosts, scripts, fonts, analytics or packages (privacy and supply chain).
- Model output, uploads, webhooks or fetched URLs used without validation; SQL or shell built from strings.

Non-blocking: missing tests for a new edge case, unclear error messages, missing audit log entries for low-risk actions.

## Steps

1. Get the full diff and the list of changed files.
2. Run `node scripts/security-diff-guard.mjs` and `node scripts/check-invariants.mjs`. Record their output verbatim.
3. Read each hunk and check it against the threat list. Record `file:line` for every finding.
4. For every new route, table or query, confirm a negative test exists (authz, tenant scope, abuse). If not, that is a blocking finding.
5. For every new package, check it exists, is the intended one and is maintained (models invent package names).
6. Run the suites the diff touched and record counts.
7. Classify each finding as blocking or non-blocking.

## Tests to write and run

- `npm test` in each touched example (`examples/worker`, `examples/vercel`, `examples/privacy-audit`), `npm run typecheck` in `examples/worker`, `supabase test db` in `examples/supabase`.
- If headers or CSP changed, the header tests must still pass: `sends security headers on every response` ([`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts)) and `pins connect-src to one database host and uses a nonce` ([`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts)).
- If env handling changed: `refuses to read server secrets through NEXT_PUBLIC_` and `flags NEXT_PUBLIC_ variables that look like secrets` ([`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts)).
- If grants or policies changed: `anon and PUBLIC hold no privileges on any table, view or sequence` and `RLS is forced on every table in public and app` ([`examples/supabase/supabase/tests/security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql)).

## Failure criteria

- Any blocking finding means the change is not ready. Say so in the first line.
- A finding without `file:line` is not a finding; find the line or mark it suspected.
- Not running the gates when they exist fails the review.

## Report format

```
## Security diff review: <branch or PR>
Verdict: BLOCK | PASS WITH NOTES | PASS

| # | Finding | Blocking? | File:line | Rule (non-negotiable / invariant / chapter) | Fix |
|---|---|---|---|---|---|

Gates: security-diff-guard <output>, check-invariants <output>
Tests run: <command> -> <pass>/<fail>
Not reviewed:
```
