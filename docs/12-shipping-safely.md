# 12 · Shipping changes safely

## What goes wrong

- A migration renames a column; the old version of the app, still serving traffic for 30 seconds, starts throwing errors.
- A refactor breaks the tenant filter on one query and customer A can see customer B's data.
- A deploy goes out on Friday evening with no way back except "fix forward".
- Moving an app to new infrastructure, a subtle difference (timezones, encoding, a missing header) only shows up for real users.

## The decisions

### Migrations

- Numbered files in the repo, applied by a tool, never by hand in a console.
- Tested on a copy of production data first.
- **Expand, then contract:** add the new column, deploy code that writes both, backfill, switch reads, and only then drop the old one. Each step is backward compatible with the version still running.

### Tests that gate the deploy

Typecheck and tests run on every push and block the deploy if they fail. Beyond unit tests, include:

- **Integration tests against a real database.** This repo runs the Worker in the actual Workers runtime with a real (local) D1 database, applying the same migrations as production.
- **Isolation tests:** for every endpoint that returns data, a test that a user from tenant A gets nothing from tenant B.
- **Security behaviour tests:** single-use tokens are single use, CSRF is enforced, headers are present. They are cheap and they stop regressions.

### Staged rollout and one-line rollback

Send a small share of traffic (for example 10%) to the new version, watch errors for a few minutes, then go to 100%. Keep the rollback command printed in the deploy output so anyone can run it at 2am.

### Moving infrastructure

1. Full backup.
2. Run the new version side by side.
3. **Parity test:** replay the same requests against old and new and compare responses byte for byte.
4. Cut over with the old version still deployable.
5. Delete the old version only after a quiet week.

### Dependencies and the CI supply chain

- **Commit lockfiles and install with `npm ci`**, so CI uses exactly the versions you tested.
- **Pin GitHub Actions to full commit SHAs**, not tags. In March 2025 the popular `tj-actions/changed-files` action was compromised and its tags were repointed to malicious code that dumped CI secrets; SHA-pinned workflows were not affected.
- Give every workflow `permissions: contents: read` by default and use `persist-credentials: false` on checkout.
- Scan for secrets on every push (this repo runs gitleaks over the full history) and before every commit (`pre-commit install` with the gitleaks hook). If a real secret leaks: **rotate first**, then clean history.
- Let a bot open update PRs for every package directory (Dependabot here), and run code scanning (CodeQL with the security-extended queries).

## In this repo

- [`migrations/`](../examples/worker/migrations) applied in tests via `applyD1Migrations()`.
- [`vitest.config.ts`](../examples/worker/vitest.config.ts) and [`test/app.test.ts`](../examples/worker/test/app.test.ts): integration tests in the real runtime.
- [`.github/workflows`](../.github/workflows): tests, typecheck and CodeQL on every push; [`.github/dependabot.yml`](../.github/dependabot.yml).

## Common mistakes

- Destructive migrations in the same deploy as the code change.
- Only testing the happy path.
- "We'll add CI later."

## Checklist

- [ ] Migrations versioned, tested on a copy, expand-then-contract
- [ ] CI blocks deploys on failing typecheck/tests
- [ ] Isolation and security-behaviour tests exist
- [ ] Staged rollout and a tested one-line rollback
- [ ] Dependency updates automated; code scanning on

---

[← Backups and recovery](11-backups.md) · [Contents](../README.md#contents) · [Monitoring and incidents →](13-monitoring-and-incidents.md)
