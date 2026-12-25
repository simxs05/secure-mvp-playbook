---
name: dependency-upgrade
description: Use when upgrading a package or framework, merging a Dependabot PR, fixing an npm audit or Dependabot alert, adding an npm override, or adding a new dependency. Runs a safe upgrade: check the advisory and changelog, change the lockfile deliberately, use overrides only with a reason, and re-run every affected suite and gate.
---

# dependency-upgrade

Follow [AGENTS.md](../../../AGENTS.md) section 5. Versions and advisories must come from live primary sources (the package's changelog, the GitHub advisory database, the vendor's security page), not memory.

## Inputs

- The package(s) and target version, or the alert / advisory ID.
- Which package directories are affected (`examples/worker`, `examples/vercel`, `examples/privacy-audit`, or the project's own).

## Files to inspect

- `package.json` and `package-lock.json` in each affected directory, including the `overrides` block (see [`examples/worker/package.json`](../../../examples/worker/package.json)).
- [`.github/dependabot.yml`](../../../.github/dependabot.yml): grouping, and the rule that major toolchain upgrades are done by hand.
- [`.github/workflows/dependency-review.yml`](../../../.github/workflows/dependency-review.yml) and [`test.yml`](../../../.github/workflows/test.yml): CI installs with `npm ci`.
- [`docs/12-shipping-safely.md`](../../../docs/12-shipping-safely.md) (dependencies and the CI supply chain) and [`docs/23-ai-agents-and-mcp.md`](../../../docs/23-ai-agents-and-mcp.md) (invented package names).

## Threats to consider

- **Typosquatting and invented packages**: a suggested name that does not exist or is not the intended project. Run `node scripts/check-package.mjs <name>` **before** `npm install`.
- **Compromised releases**: a new version published by an attacker; prefer versions that have been out for a while unless it fixes an exploited advisory.
- **Install scripts** running code at install time.
- **Silent lockfile drift**: `npm install` resolving many unrelated packages to new versions.
- **Overrides that outlive their reason**, pinning a transitive dependency below a later fix.
- **Breaking security behaviour**: a framework upgrade that changes header, cookie, CSP or middleware defaults.
- **GitHub Actions on tags** instead of commit SHAs.

## Steps

1. Identify: run `npm audit` and `npm ls <package>` in each affected directory. Record the advisory ID, severity, affected and fixed versions from the advisory page.
2. Read the changelog between current and target versions; note breaking changes and anything touching security defaults.
3. For a new package: confirm on the registry that the name, publisher and repository are the intended ones and that it is maintained. Ask the user before adding it.
4. Upgrade the direct dependency: `npm install <pkg>@<version>` in that directory only. For majors in this repo, upgrade the toolchain together by hand (Dependabot ignores majors on purpose).
5. If only a transitive dependency is vulnerable and the parent has no fixed release, add an `overrides` entry to the smallest safe range, and write the reason (advisory ID, parent package, when to remove it) in the PR description.
6. Review the lockfile diff: `git diff --stat -- '**/package-lock.json'` and confirm only expected packages changed.
7. Install clean like CI: `rm -rf node_modules && npm ci`.
8. Run every suite and gate (below). If a security test fails, fix the code or stop; never edit the test.
9. Re-run `npm audit` and record the result.

## Tests to write and run

- `npm ci && npm test` in each affected example; `npm run typecheck` in `examples/worker`; `npm run check:bundle` after a production build in a real Next.js app.
- Security-default tests most likely to break on framework upgrades (titles verified): `sets the baseline headers`, `pins connect-src to one database host and uses a nonce`, `returns JSON 401 for APIs and a redirect for pages` ([`examples/vercel/test/vercel.test.ts`](../../../examples/vercel/test/vercel.test.ts)); `sends security headers on every response`, `uses each magic link once and sets a hardened cookie` ([`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts)); `rejects a tampered body` ([`examples/worker/test/security.test.ts`](../../../examples/worker/test/security.test.ts)).
- Gates: `node scripts/security-diff-guard.mjs` and `node scripts/check-invariants.mjs`.
- If the upgrade touches Supabase CLI or Postgres: `supabase test db` in `examples/supabase`.

## Failure criteria

- An unexplained package change in the lockfile fails.
- An override without a written reason and removal condition fails.
- Any failing or skipped test fails; editing a test to pass fails.
- A version or advisory claim without a cited primary source is unverified.

## Report format

```
## Dependency upgrade: <package(s)>
| Package | From | To | Why (advisory ID / feature) | Source | Breaking changes |
|---|---|---|---|---|---|

Overrides added or removed (with reason and removal condition):
Lockfile diff summary (packages changed):
npm audit before -> after:
Tests run: <command> -> <pass>/<fail>
Not verified:
```
