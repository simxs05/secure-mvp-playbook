# Changelog

All notable changes to this playbook are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow the rules in [docs/release-process.md](docs/release-process.md): a **major** version changes a gate or an invariant id, a **minor** version adds a chapter or a tool, a **patch** fixes things.

Nothing was tagged before `v1.0.0`, so the history below is reconstructed from `git log` on `main` and grouped by day, with pull request numbers where there was one.

## [Unreleased]

## [1.0.0] - 2026-12-22

First tagged release: 28 chapters, ASVS 5.0 mapping, security gates, mutation testing, platform checks, existing-app audit, privacy tooling, cookie-consent reference and 491 tests. Also added: issue templates, [ROADMAP.md](ROADMAP.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

### Added

- Chapter 27, [supply chain](docs/27-supply-chain.md): lockfiles and integrity, actions pinned by SHA, Dependabot grouping and cooldown, install scripts, SBOMs, attestations and how to verify them, and what is still not covered.
- `scripts/dep-policy.mjs` and [`security/dependency-policy.json`](security/dependency-policy.json): dependency policy as code. Fails on packages without an sha512 `integrity`, on anything not resolved from the npm registry over HTTPS (git, tarball URLs, local files), and on install scripts that are not allowlisted with a reason. Lists the packages a pull request adds or changes. On pull requests that change a lockfile it also asks the registry for publish age (under 7 days fails) and deprecation. 19 tests with fixture lockfiles.
- `scripts/sbom.mjs`: CycloneDX SBOMs for each example (`npm sbom`, lockfile only) and for the Python tool. 9 tests.
- `sbom.yml` workflow: SBOMs as a workflow artifact on every push to `main`. On a published release it also signs build provenance and SBOM attestations with `actions/attest` and attaches the source archive, the SBOMs and `SHA256SUMS` to the release.
- `supply-chain.yml` workflow: the dependency policy on every pull request and push to `main`.
- `hygiene.yml` workflow and `scripts/hygiene-issue.mjs`: on the 1st of each month, opens or updates one "Monthly security hygiene" issue built from [docs/operations.md](docs/operations.md), with the Scorecard score, `npm audit` per example, open Dependabot PRs, and the age of the ZAP image and atheris pins. `--dry-run` prints the issue locally. 13 tests.
- This changelog and [docs/release-process.md](docs/release-process.md).

### Changed

- CI installs every example with `npm ci --ignore-scripts` in `test.yml` and `dast.yml`; no dependency install script runs in those jobs.
- Dependabot: 7-day cooldown on version updates for npm, GitHub Actions and pip (security updates are not delayed); action bumps grouped into one PR.

## 2026-12-22

### Added

- Python fuzzing: Atheris fuzzes the ASVS table generator's Markdown escaping in CI, 60 seconds per run; `md_cell()` now escapes pipes, backslashes and newlines (#13).
- Security gates (#12): 29 invariants in `security/invariants.json`, each naming ASVS ids and the exact tests that prove it; `check-invariants.mjs`, `security-diff-guard.mjs` (fails a PR that adds known dangerous patterns) and `security-evidence.mjs` (pass, fail or unknown per invariant from the tests that ran); `security/data-inventory.json` and `privacy-audit --inventory`; chapter 24.
- Feature threats (#12): eight feature pages with incidents, threat/control/test tables and checklists; Worker modules for team invites, API keys and upload checks, with 23 new tests.
- Agent kit (#11, #12): AGENTS.md security workflow, ten Claude Code skills, Cursor rules, Copilot instructions, `docs/ai-workflow.md`, opt-in hooks and a prompt library for chat assistants.

### Changed

- Magic links: a new link deletes the admin's older unused links; sign-out sends `Clear-Site-Data` (#12).
- Example code counts in GitHub's language stats, so Scorecard detects the fuzzing.
- Dependabot watches the hash-pinned atheris requirement (#14).

### Fixed

- CodeQL findings in the gate scripts: comment-end parsing in the allow parser and backslash escaping in the evidence Markdown, with regression tests (#12).

### Removed

- Committed Python bytecode; `__pycache__/` is ignored.

## 2026-12-21

### Added

- OWASP ASVS 5.0 mapping, threat models by app type, and the operations page with secret inventory, rotation and restore runbooks (#10).
- Property-based fuzz tests with fast-check in the Worker suite; they found and fixed an email-redaction gap (#10).
- Assurance (#9): OWASP ZAP baseline scan in CI against the running Worker, monitoring in code (redacting logs, signed alerts with a cooldown, `/healthz`, scheduled audit-chain check), a Supabase grants audit in pgTAP, a client-bundle secret scan for the Vercel example, previous-secret webhook rotation, master-key rotation and a restore drill.
- Chapters 22 and 23 (#8): crypto-shredding, a hash-chained audit log, honeytokens, Global Privacy Control and CSP reports in the Worker; AI agents and MCP. OpenSSF Scorecard and dependency review in CI.
- Chapter 21: advanced Supabase, Vercel and Cloudflare hardening.
- Guidance for AI coding agents and a responsibility note.

### Changed

- Chapter 10 and chapter 17 split clarified.

### Security

- All open Dependabot alerts fixed with `undici`, `sharp`, `ws` and `zod` overrides; Scorecard read-all token permissions; full security policy (#10).
- Dropped the deprecated `report-uri` CSP directive (ZAP rule 10055) and made the bundle scanner open each file once (CodeQL race finding) (#9).

## 2026-12-20

### Added

- First version: chapters, checklists, templates and tested Worker examples.
- In-depth chapters, the STRIDE threat model, the full example Worker with D1 integration tests, CodeQL and Dependabot.
- Supabase and Vercel chapters (15, 16) with tested examples and pgTAP tests in CI (#5).
- Privacy policy and terms chapter, DNS and email, more attack surfaces, and the privacy audit tool (#6).
- Automation platforms chapter and the DPA checklist (#7).

### Changed

- CI: actions bumped; Dependabot ignores major toolchain bumps. Supabase CLI version pinned (#5).

### Fixed

- Lockfile sync for `npm ci` (#6); pgTAP test count.

### Security

- Removed a placeholder webhook secret; tests generate a random one per run.
- Hardening from a security review and CI supply-chain hardening (#6).

[Unreleased]: https://github.com/simxs05/secure-mvp-playbook/commits/main
