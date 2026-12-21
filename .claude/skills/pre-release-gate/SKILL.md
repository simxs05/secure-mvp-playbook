---
name: pre-release-gate
description: Use before a production deploy, a launch, a release tag, or making a preview public. Runs the release checklist and produces a GO or NO-GO with evidence and an owner for every item. Unverified items count as NO-GO unless a human accepts the risk in writing.
---

# pre-release-gate

Follow [AGENTS.md](../../../AGENTS.md) section 5. Do not deploy anything yourself: deploying needs explicit human approval.

## Inputs

- The release: branch, commit or tag, and the target environment.
- The deployed preview URL, if any.
- Who owns the release and who can accept risk.

## Files to inspect

- [`checklists/pre-deploy.md`](../../../checklists/pre-deploy.md) and, for a first launch, [`checklists/launch-checklist.md`](../../../checklists/launch-checklist.md).
- [`docs/12-shipping-safely.md`](../../../docs/12-shipping-safely.md) (migrations, staged rollout, rollback, supply chain).
- [`docs/11-backups.md`](../../../docs/11-backups.md) and [`docs/operations.md`](../../../docs/operations.md) section 5 (restore drill) and section 6 (alerts).
- [`docs/14-launch.md`](../../../docs/14-launch.md).
- Security config: headers and CSP ([`templates/_headers`](../../../templates/_headers), [`examples/vercel/lib/security-headers.ts`](../../../examples/vercel/lib/security-headers.ts), [`examples/worker/src/headers.ts`](../../../examples/worker/src/headers.ts)), [`.zap/rules.tsv`](../../../.zap/rules.tsv).
- CI results for the release commit: [`.github/workflows/`](../../../.github/workflows) (test, codeql, secrets, dast, dependency-review).

## Threats to consider

- A secret in the code, history or client bundle.
- Missing or weakened headers and CSP on the real deployment.
- A migration that cannot be rolled back, or destructive changes shipped with the code that depends on them.
- No recent restore drill, so backups are unproven.
- Alerts not wired, so an incident goes unnoticed.
- Known-vulnerable dependencies.
- Privacy policy out of date with the real cookies and hosts.
- No rollback path.

## Steps

1. Confirm CI is green on the exact release commit; record each job.
2. Secret scan: gitleaks result from CI, plus `npm run check:bundle` in `examples/vercel` (or the project's equivalent) after a production build.
3. Headers and CSP: request the preview URL and compare response headers with the expected set; check the DAST job result.
4. Dependencies: `npm audit --omit=dev` in each package, plus the dependency-review result.
5. Gates: `node scripts/security-diff-guard.mjs` and `node scripts/check-invariants.mjs` (when present) against the release diff.
6. Backups: date of the last restore drill (`examples/worker/scripts/restore-drill.sh`, operations section 5). Older than the policy allows is NO-GO.
7. Alerts: confirm the alert webhook is set and a test alert arrived.
8. Privacy: run `examples/privacy-audit` against the preview and diff with the policy.
9. Rollback: write the one-line rollback command and the migration plan.
10. Walk every unticked box in the checklists. Mark each item GO, NO-GO or UNVERIFIED with evidence and an owner.

## Tests to write and run

Run every suite and record counts: `npm test` and `npm run typecheck` in `examples/worker`, `npm test` in `examples/vercel` and `examples/privacy-audit`, `supabase test db` in `examples/supabase`, or the project's own commands.

Key tests that must be green (titles verified):

- `sends security headers on every response` ([`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts)).
- `refuses to run in mock mode unless mock mode is explicitly allowed` (same file).
- `fails on a service-role JWT and prints file:line without the key` and `refuses to pass when there is nothing to scan` ([`examples/vercel/test/bundle-check.test.ts`](../../../examples/vercel/test/bundle-check.test.ts)).
- `fails closed when the secret is not configured` ([`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts)).
- `GET /healthz answers {ok, db} and nothing else` ([`examples/worker/test/observability.test.ts`](../../../examples/worker/test/observability.test.ts)).

## Failure criteria

- Any NO-GO item means NO-GO overall.
- Any UNVERIFIED item is NO-GO unless a named human accepts the risk in writing; record who and when.
- Failing or skipped tests are NO-GO.

## Report format

```
## Pre-release gate: <release> -> <environment>
Decision: GO | NO-GO

| Item | Status (GO / NO-GO / UNVERIFIED) | Evidence | Owner |
|---|---|---|---|
| CI green on commit | | | |
| Secret scan (history + bundle) | | | |
| Headers and CSP on preview | | | |
| Dependency advisories | | | |
| Security gates | | | |
| Restore drill date | | | |
| Alerts wired and tested | | | |
| Privacy audit vs policy | | | |
| Migrations reversible | | | |
| Rollback command | | | |

Risks accepted (who, when, why):
Not verified:
```
