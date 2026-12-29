# Changelog

All notable changes to this playbook are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow the rules in [docs/release-process.md](docs/release-process.md): a **major** version changes a gate or an invariant id, a **minor** version adds a chapter or a tool, a **patch** fixes things.

Nothing was tagged before `v1.0.0`, so the history below is reconstructed from `git log` on `main` and grouped by day, with pull request numbers where there was one.

## [Unreleased]

### Added

- Eight chapters on running a product, not only securing it. Each scaling or tooling step names the signal that justifies it: [30 performance and caching](docs/30-performance-and-caching.md), [31 scaling and load testing](docs/31-scaling-and-load-testing.md), [32 reliability and spending limits](docs/32-reliability-and-spending-limits.md), [33 billing and subscriptions](docs/33-billing-and-subscriptions.md), [34 consumer law and honest UX](docs/34-consumer-law-and-honest-ux.md), [35 from idea to paying users](docs/35-from-idea-to-paying-users.md), [36 accessibility and search](docs/36-accessibility-and-search.md), [37 mobile apps and stores](docs/37-mobile-apps-and-stores.md). Their snippets are illustrative and not covered by the test suites.
- Launch checklist: performance and scale, reliability and spend, money and consumers, quality and cleanup.
- Tested modules in the example Worker for code that was only in the chapters: [`jobs.ts`](examples/worker/src/jobs.ts), [`provider-call.ts`](examples/worker/src/provider-call.ts), [`shared-cache.ts`](examples/worker/src/shared-cache.ts), [`billing.ts`](examples/worker/src/billing.ts), [`store-notification.ts`](examples/worker/src/store-notification.ts). Migration `0007`, 34 tests, invariants SEC-042 and SEC-043, 13 mutants. The retention job now deletes finished jobs after 30 days.
- `reconcileSpendOrAlert()`: alerts when the real cost passes the daily cap.
- Free tier abuse ([33](docs/33-billing-and-subscriptions.md#one-person-twenty-free-accounts)): `reserveFreeBudgetOrAlert()` gives all free users one shared budget, so many fake accounts can't switch AI off for paying customers. 3 tests, 1 mutant.
- Short sections on email warm-up ([18](docs/18-domains-dns-and-email.md)), made-up staging data ([31](docs/31-scaling-and-load-testing.md)) and more than one currency ([33](docs/33-billing-and-subscriptions.md)). Accepted risk AR-16 (DNS rebinding).

### Fixed

- [Chapter 31](docs/31-scaling-and-load-testing.md): the job example had a 10-minute lease while a consumer may run for 15, and a worker that lost its lease could overwrite the new owner's result. If you copied it, switch to `jobs.ts`.
- [Chapter 32](docs/32-reliability-and-spending-limits.md): the retry wrapper ignored `Retry-After` dates and retried spending-limit errors, against the chapter's own advice.
- [Chapter 30](docs/30-performance-and-caching.md): the cache lock let every waiting request run the slow query after one second.
- [Chapter 37](docs/37-mobile-apps-and-stores.md): the App Store endpoint read a body of any size before checking the signature.
- README: says which code is tested and which is illustrative.
- [Payments threats](docs/feature-threats/payments.md): webhook ordering no longer relies on the event's `created` time, which Stripe advises against. The example fetches the current subscription instead. If you copied the old snippet, update it.
- [Chapter 14](docs/14-launch.md) and [chapter 16](docs/16-vercel.md): Vercel's rules on load tests and penetration testing, branch-domain previews without `noindex`, Spend Management, and `dynamic` with Cache Components.
- [Chapter 17](docs/17-privacy-policy-and-terms.md): cookieless analytics is not automatically consent-free in the EU. Google Fonts and US texting rules updated.

## [2.0.0] - 2026-12-25

**Major release.** Some gates and examples are stricter than in v1.0.0, so code copied from it can fail or need changes: see the entries marked "Breaking for copied code". If you copied anything from v1.0.0, read **Security** and **Fixed** first.

### Added

- [`scripts/check-package.mjs`](scripts/check-package.mjs): checks npm packages before they are installed (exists, not a lookalike, not newly registered, not a fresh release, widely used, not deprecated). `dep-policy.mjs` applies the name and age rules to lockfile changes, and `AGENTS.md` tells agents to run it first.
- Authorization matrix for the Worker ([`test/authz-matrix.json`](examples/worker/test/authz-matrix.json)): every route and tenant operation with who may use it. The tests are generated from it, and a route that is not listed fails the build. Invariants SEC-040 and SEC-041; three new mutants.
- Supabase migration [`20261222000001_rate_limit_hardening.sql`](examples/supabase/supabase/migrations/20261222000001_rate_limit_hardening.sql): the generic `app.hit_rate_limit(scope, max, window)` is now owner-only and rejects a window outside 1 to 86400 seconds, a max outside 1 to 100000 and any scope not in the server-side `app.rate_limit_scopes` allow-list; `authenticated` gets the argument-free `app.hit_documents_rate_limit()` instead, which the documents trigger uses; each hit deletes the caller's expired windows. Before, any signed-in user could call it over RPC with a zero window (division by zero) or unlimited made-up scopes (unbounded `rate_hits` rows). 13 new pgTAP assertions (43 in total) and invariant SEC-035.
- [`docs/accepted-risks.md`](docs/accepted-risks.md): the register of known gaps we accept, why, what covers them and what would close them.
- [`.github/CODEOWNERS`](.github/CODEOWNERS) for the gates, scripts, CI, agent configuration, adversarial suite, example tests and migrations, with a note in [chapter 24](docs/24-security-gates.md) (new section 6) that it only enforces with "Require review from Code Owners", which a solo maintainer cannot satisfy on their own pull requests.
- Adversarial cases H19 (trailing dot), H20 (case-changed `cp` over a gate), E02 (`git add -A && git commit` with a new untracked file), E03 (edit through a symlinked folder) and known gap G12 (re-granting the generic rate-limit function, caught by pgTAP). `scripts/test/main-guard.test.mjs` runs every CLI script through a symlinked path.
- Legal by jurisdiction: [Greece](docs/legal/greece.md) (legal forms, myDATA, mandatory B2B e-invoicing dates, VAT Code Law 5144/2024, withholding, late payment Law 4152/2013, e-signatures Law 4727/2020, Law 4624/2019), [EU](docs/legal/eu.md) (reverse charge, ViDA, Late Payment Directive, eIDAS levels, GDPR Art. 30 and 37, AI Act Art. 50 after Regulation 2026/1744, Data Act switching, consumer withdrawal button, EAA), [US](docs/legal/us.md) (work for hire vs assignment, 1099-NEC $2,000 threshold, SaaS sales tax, ESIGN, CCPA service-provider contracts, FTC, COPPA, TCPA, ADA Title II dates) and [solo vs SMB](docs/legal/solo-vs-smb.md). Templates: [CCPA service provider addendum](templates/ccpa-service-provider-addendum.md), [invoice checklist for Greece and the EU](templates/invoice-checklist-greece-eu.md); MSA governing-law and late-payment notes per jurisdiction. Checked 2026-12-22; not legal or tax advice.
- Chapter 29, [legal contracts for builders](docs/29-legal-contracts-for-builders.md), and a new [`docs/legal/`](docs/legal/README.md) area: MSA, SOW and change requests, DPA mapped to GDPR Art. 28(3) clause by clause, sub-processors and international transfers (SCCs 2021/914 modules, UK IDTA and Addendum, EU-US DPF and its pending appeal), terms for SaaS, payments and chargebacks (Stripe dispute mechanics, 3D Secure, Visa CE 3.0), international tax basics (W-8BEN vs W-8BEN-E vs W-9, EU VAT reverse charge and OSS) and HIPAA (when a BAA is needed, which vendors sign one and on which plans). Every claim checked against primary sources in December 2026; not legal or tax advice.
- Templates: [`msa-template.md`](templates/msa-template.md), [`sow-template.md`](templates/sow-template.md) with a change order, [`dpa-template.md`](templates/dpa-template.md) with per-service annexes, [`subprocessor-list-template.md`](templates/subprocessor-list-template.md), [`client-onboarding-legal-checklist.md`](templates/client-onboarding-legal-checklist.md). [`dpa-checklist.md`](templates/dpa-checklist.md) now covers the infringing-instruction duty, breach deadlines counted from awareness, and vendors' DPA links.
- Chapter 20: n8n hosting options compared (n8n Cloud, managed hosts, PaaS, DIY VPS) with dated prices, the Sustainable Use License and what agencies may sell, sizing and disk, task runners, recent n8n advisories, structured output parsers, Supabase pgvector traps in low-code RAG, Google OAuth scopes and Apps Script webhooks, Telegram secret tokens, agent tool auth, the HTTP Request node, and scraping (RFC 9309, privacy regulators' guidance).
- Chapter 09, section 3: pointers to the low-code RAG traps and chunk-level deletion.
- Chapter 09, [AI features](docs/09-ai-features.md), rewritten to the depth of chapter 23 for the product side: threats mapped to the OWASP Top 10 for LLM Applications 2025, prompt injection (direct and indirect), output handling, RAG tenant isolation, tool-call permissions, PII minimisation, provider retention and training terms, cost limits, evals, logging and human approval, each with the test that proves it.
- `examples/worker/src/rag.ts` and migration `0005_ai.sql`: retrieval bound to the session tenant in the SQL; a tenant id in the request is ignored. `examples/worker/src/ai-tools.ts`: tool allowlist, strict argument schemas, secret check, HMAC approval tokens bound to the exact call, SSRF checks, redirects refused, escaped output. 11 tests in `test/ai.test.ts`.
- Invariants SEC-032 (RAG tenant binding), SEC-033 (tool allowlist and approval), SEC-034 (SSRF block); 12 new security mutants, all killed.
- Adversarial suite: 16 application-level cases (A01 to A12, G11, C08 to C10) that run the Worker AI modules under Node.
- `scripts/check-docs.mjs`: fails when skill, chapter, invariant or mutant counts in the docs drift, when an "AGENTS.md section N" reference has no heading, when a chapter is missing from the README, or when a relative link is broken. 7 tests; runs in `security-gates.yml`.
- ASVS: 1.3.6 now Tested; 8.2.2 and 15.3.2 cite the new tests.
- `fetchForTool` resolves the host through Cloudflare's DNS-over-HTTPS JSON API before fetching and refuses private, loopback, link-local, metadata, NAT64 and reserved answers, or a failed lookup (pluggable `resolver`). Adversarial gap G11 is closed and is now case A13; new control C11. Mutants `ssrf-allowlist-fails-open` and `ssrf-resolved-address-unchecked`, both killed (86 in total). SEC-034 cites four more tests.
- Security evidence includes pgTAP: a `pgtap` job in `security-gates.yml` runs the database tests through `psql`, uploads the TAP output, and the evidence job passes it with `--tap supabase=...`, so the database invariants show pass or fail. If the artifact is missing they stay unknown, never pass.
- Diff guard semantic layer, [`scripts/security-semantic.mjs`](scripts/security-semantic.mjs): `insecure-random-flow`, `service-role-via-import` and `cors-origin-reflected` follow values through variables and imports. Uses the TypeScript compiler from `examples/worker` when installed (no root dependency), otherwise a regex fallback, and says which ran. 8 tests.
- Chapter 10: purpose, lawful basis (Art. 6(1)(c) per the ICO, or 6(1)(f)), minimal content and a yearly retention review for the suppression list; data inventory updated.
- [`docs/ai-workflow.md`](docs/ai-workflow.md): what is enforced and what is advisory, per agent runtime.

### Changed

- The Vercel example is now a small Next.js app that builds. CI runs `next build`, scans the real client bundle and runs 7 browser tests against the production build. Correction to an earlier entry: on self-hosted `next start` 16.5.3 the page also hydrated without the CSP on the forwarded request headers, because Next copies middleware response headers there; setting it explicitly stays, as the Next.js guide says.
- The Worker mutation run is split over 4 parallel CI jobs (`--shard i/n`), same mutants in a fraction of the time.
- Mutation testing also covers the Supabase migrations and the Vercel example (33 mutants each, 157 in total). The first run found 16 controls no test protected; all have tests now.
- Supabase migration [`20261225000001_schedule_purges.sql`](examples/supabase/supabase/migrations/20261225000001_schedule_purges.sql): pg_cron runs `app.purge_rate_hits` daily and trims its own run history. 8 new pgTAP assertions (51 in total).
- CI: docs-only pull requests (only `.md`, `LICENSE` or images changed) skip the heavy jobs (Supabase, pgTAP, ZAP, CodeQL, example suites) through a `changes` job; skipped jobs count as passed for required checks. Fail-safe: if the check cannot decide, everything runs.
- **Breaking for copied code:** `checkFetchUrl` and the `fetch_url` tool fail closed when no `allowedHosts` is configured. For local experiments set `allowAnyHostInDevelopment: true`. `checkFetchUrl` now takes a policy object (`{ allowedHosts }`) instead of an array.
- **Breaking for copied code:** `gateToolCall` refuses every side-effect tool unless `consumeApproval` is set (use `d1ApprovalConsumer(env.DB)` and apply migration `0006_hardening.sql`), and approval tokens now have three parts (`exp.jti.mac`): tokens minted before the upgrade are refused. `createApiKey`/`revokeApiKey` need the actor to be a tenant admin or owner in `memberships`. `wrangler.toml` no longer runs in mock mode: copy `.dev.vars.example` to `.dev.vars` for local development and set `APP_ORIGIN` for production. Oversized bodies get `413` instead of `400`.

### Fixed

- `wrangler.toml` did not say that live mode needs `EMAIL_FROM`; without it no sign-in link was ever sent. It is documented there, and the error now names the missing setting.
- Adversarial gap G06: `protect-gates.mjs` resolved `..` but compared paths case-sensitively, so `Security/Invariants.json` edited the real file on macOS and Windows. It now resolves symlinks (realpath of the longest existing prefix), compares lower-cased paths and ignores trailing dots, spaces and `::$DATA`. `guard-bash.mjs` compares case-insensitively too, collapses `//` and `/./`, and now blocks `cp` or `install` into a gate path (that check was unreachable before).
- Adversarial gap G09: `run-security-gates.mjs` ran the diff guard without `--worktree`, so the commit gate never saw what was staged for the commit being made. It now passes `--worktree` (commit and Stop), and `--worktree` also scans new untracked files that `git add -A` would commit.
- Adversarial gap G10: the gate scripts and other CLIs compared `resolve(argv[1])` with the module path, so started through a symlinked folder they imported, did nothing and exited 0 (fail-open). They now compare real paths on both sides, and `run-security-gates.mjs` resolves the project folder first.
- Worker: request bodies are capped **while streaming** (`src/body.ts`): a chunked body without `Content-Length` used to be read whole before the 4 KB check, and the email webhook read the whole unauthenticated body before checking its signature. Now 4 KB for forms and 256 KB for the webhook, `413` past the cap, stream cancelled (SEC-028).
- Worker: a JSON field that should be text but is an object (`{"email":{"toString":1}}`) threw inside `String()` and returned `500`, which an unauthenticated client could use to trip the `error_spike` alert. Text fields are now strings or `400`.
- Worker: rate-limit keys use the IPv6 `/64` (`ipBucket`) and the inbox without `+tag` (`emailBucket`), so rotating addresses inside a `/64` or tagging one victim's address no longer resets the limits.
- Worker: the subscribe upsert checks suppression in its own `WHERE` and mails only when it changed a row, so a complaint landing between the check and the write can't be overwritten back to `pending` (SEC-038).
- Worker: `wrangler.toml` ships fail-closed production values (`MODE = "live"`, no `ALLOW_MOCK`, no `APP_ORIGIN`); live mode refuses to run without an `https` `APP_ORIGIN`; mock values moved to `.dev.vars.example`. A plain `wrangler deploy` used to run in mock mode.
- Worker AI gate: approval tokens are single use (random id claimed atomically in the new `used_approvals` table through `d1ApprovalConsumer`; no store means no side effects) (SEC-036); `fetchForTool` stops reading at `maxBytes` instead of buffering the whole response; `addressBlocked` refuses IPv4-compatible, IPv4-translated, 6to4 (with a blocked embedded address) and Teredo IPv6 forms; `renderModelOutput` also drops reference-style images, link definitions and nested-bracket alt text.
- Worker: `createApiKey` and `revokeApiKey` require a tenant admin or owner, like invites (SEC-037).
- Worker: the entry module exports only handlers (a test checks it): a named constant export makes workerd refuse to start, which the DAST job caught on this change.
- Worker: `contentDisposition` replaces lone surrogates before encoding (it threw a `URIError`, a 500).
- Worker: the 30-minute audit check verifies only rows after a checkpoint (new `audit_checkpoint` table) and the daily run walks the whole chain; a check that throws raises `audit_check_failed`. A failed alert delivery no longer mutes its kind for 15 minutes (retry after one minute). Canary-key hits written to the audit log are capped per day (the alert still fires). The retention job now also deletes CSP reports and webhook ids older than 30 days and expired approval ids (SEC-039). `Vary: Sec-GPC` is sent on both GPC variants.
- Vercel: middleware forwards the CSP on the request headers as well (Next.js reads the nonce for its own scripts from there; with only `x-nonce`, `'strict-dynamic'` blocked them and pages did not hydrate). A missing or too-short `CRON_SECRET` now answers `500` with the reason and logs it instead of a silent `401`.
- Consent: withdrawing also expires the category's cookies on each parent domain (and an optional `data-cookie-domain`), so `_ga` set on `example.com` from `www.example.com` is removed.
- Diff guard: two new SQL rules, `definer-granted-to-clients` (a `security definer` function from the same change granted to `authenticated`, `anon` or `public`) and `table-without-rls` (a `public` table created without enabling RLS in the same change).
- Adversarial suite: A14 (approval replayed), A15 (6to4 address wrapping cloud metadata) and A16 (reference-style image exfiltration). Five new security mutants (body cap, single-use approval, API-key role check, IPv6 `/64` key, suppression race).
- Chapter 20: execution pruning, environment access and excluded nodes described with n8n's current defaults.
- README said 10 Claude Code skills; there are 11. Template placeholder links that pointed at a missing file `link`.

### Security

- **The Worker example revealed admin addresses during an email outage.** The sign-in route answered `500` for an admin and `202` for anyone else when the email provider failed, and took longer for an admin when it worked. Signup had the same flaw for subscribed addresses. The lookup, the database writes and the mail now all happen after the response, and failures are logged and counted. **If you copied `magicLink()` or `subscribe()`, take this fix.** Found while testing a real Cloudflare deployment.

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

[Unreleased]: https://github.com/simxs05/secure-mvp-playbook/compare/v2.0.0...main
[2.0.0]: https://github.com/simxs05/secure-mvp-playbook/compare/v1.0.0...v2.0.0
