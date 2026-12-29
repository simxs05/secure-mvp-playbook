<div align="center">

# Secure MVP Playbook

**How to ship a SaaS or app that is secure and private by default, then keep it fast, reliable, legal and growing.**

[![test](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/test.yml/badge.svg)](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/test.yml)
[![codeql](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/codeql.yml/badge.svg)](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/codeql.yml)
![tests](https://img.shields.io/badge/tests-672%20passing-2ea44f)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/simxs05/secure-mvp-playbook/badge)](https://scorecard.dev/viewer/?uri=github.com/simxs05/secure-mvp-playbook)
[![secrets](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/secrets.yml/badge.svg)](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/secrets.yml)
![Supabase](https://img.shields.io/badge/Supabase-RLS%20tested-3ECF8E?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-Next.js-000?logo=vercel)
![Mapped to ASVS 5.0](https://img.shields.io/badge/mapped%20to-ASVS%205.0-000)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![GDPR](https://img.shields.io/badge/GDPR-by%20design-2f4fd8)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

</div>

Small teams rarely get hacked by geniuses. They get hurt by boring things: a leaked API key, an admin account without 2FA, a signup form that turns into a spam cannon, a deploy with no way back, a privacy policy copied from a template that doesn't match the code.

This repo is the checklist I use to avoid all of that. It's written from building and running production systems, kept generic so anyone can reuse it.

It covers the two stacks most small teams actually use:

- **Supabase + Vercel + Next.js**, the default startup stack: RLS that is enabled, forced and tested in SQL, safe Vercel config, middleware, crons and secrets.
- **Cloudflare Workers + D1**, the free option that is also very reliable for specific jobs: forms, webhooks, static sites and small edge APIs.

> ⚠️ **Use at your own risk.** Everything here is provided as is, without warranty, and is not legal, tax or professional security advice. You are responsible for the security and compliance of anything you build with it. Read the [Disclaimer](DISCLAIMER.md) before using it.

Chapters 01 to 29 cover security, privacy and contracts. Chapters 30 to 37 cover the rest of running a product: speed, scaling, reliability, billing, consumer law, finding customers, accessibility and mobile. Each scaling step comes with the signal that tells you to take it.

## What's inside

| | |
|---|---|
| 📖 **[37 chapters](#contents)** | Each one: what goes wrong, the decisions and trade-offs, code, common mistakes, a checklist. Code that links to a file in `examples/` or `tools/` is tested in CI; other snippets are illustrative, so test them in your project |
| 🎯 **[Threat model](docs/threat-model.md)** | STRIDE table mapping every threat to a chapter and a file |
| ✅ **[Launch checklist](checklists/launch-checklist.md)** | Copy into your launch issue, tick every box |
| 🧩 **[A working Worker](examples/worker)** | Signup with double opt-in and suppression, scanner-safe magic links, CSRF, atomic webhooks and cost caps, plus crypto-shredding, a hash-chained audit log, honeytokens, Global Privacy Control, CSP reports, team invites, API keys, upload checks, background jobs with leases and fencing, provider calls, a shared cache, subscription access, redacting logs, alerts with a cooldown, `/healthz` and a restore drill. 209 tests in the real Workers runtime with D1, plus tenant-scoped AI retrieval and a tool-call gate (allowlist, approvals, SSRF block that fails closed and checks resolved addresses) |
| 🐘 **[Supabase example](examples/supabase)** | Multi-tenant RLS (enabled + forced), definer functions with pinned `search_path`, `security_invoker` views, DB-level rate limit (owner-only generic function, validated arguments, argument-free wrappers), audit trail. 51 pgTAP tests against real Supabase Postgres in CI, including a data-driven grants audit |
| 🔍 **[Privacy audit](examples/privacy-audit)** | Lists the cookies, storage and third-party hosts your site really uses, on one page, a list, a same-origin crawl or behind sign-in (`--login`, `--storage-state`), so the privacy policy matches reality; `--inventory` fails on any host not in [`security/data-inventory.json`](security/data-inventory.json), on any page |
| 🍪 **[Cookie consent](examples/consent)** | Only if you need non-essential cookies: no tags before opt-in, "Reject all" as prominent as "Accept all", unticked categories, versioned consent record, always-visible withdrawal, Global Privacy Control as reject. Dependency free, 9 Playwright tests |
| ▲ **[Vercel example](examples/vercel)** | Headers, nonce CSP, middleware allow-list, cron auth that fails closed, `NEXT_PUBLIC_` secret guard, client-bundle secret scan. A small app that really builds: 23 unit tests and 7 browser tests against the production build |
| 🛡️ **CI you can see** | Four test jobs (Workers, Supabase pgTAP, Vercel, privacy audit), [security gates](docs/24-security-gates.md) (invariants, diff guard, evidence report), CodeQL, gitleaks over the full history, OpenSSF Scorecard, dependency review on pull requests, actions pinned to commit SHAs, `npm ci`, least-privilege tokens, protected `main`, Dependabot |
| 📄 **[Templates](templates)** | Fill-in privacy policy and terms of use, security headers, `security.txt`, `SECURITY.md`, one-page incident plan, DPA checklist, and client contracts: MSA, SOW, DPA, sub-processor list, onboarding checklist |
| ⚖️ **[Legal](docs/legal/README.md)** | MSA, SOW, DPA clause by clause (GDPR Art. 28), sub-processors and transfers, SaaS terms, chargebacks, W-8BEN and VAT basics, HIPAA BAAs, Greece, EU and US guides, solo vs SMB. Not legal advice |

## How this is verified

Every pull request runs:

| Job | What it proves |
|---|---|
| `test / examples` | Worker typecheck + 209 tests (incl. property-based fuzzing) in the Workers runtime with D1 |
| `test / supabase` | 51 pgTAP assertions: tenant isolation, RLS forced, grants audit, function privileges, rate-limit abuse |
| `test / vercel` | 23 unit tests, `next build`, the client-bundle secret scan on the real bundle, then 7 browser tests (hydration under the strict CSP, nonces, injected scripts, redirects) |
| `test / privacy-audit` | Cookies, storage and third-party hosts from a real browser, across a crawl and after sign-in; fails on a host missing from the data inventory (12 tests) |
| `test / consent` | The cookie-consent example in a real browser: nothing loads or sets cookies before consent or after Reject, Accept loads the tag, withdrawal removes it, GPC rejects, Reject and Accept equal and visible at 375px, and parent-domain cookies are cleared too (9 tests) |
| `security-gates` | [Security gates](docs/24-security-gates.md): 43 [invariants](security/invariants.json) must each name tests that exist; a diff guard fails a PR that adds known dangerous patterns (RLS off, grants to `anon`, `'unsafe-inline'` in `script-src`, `NEXT_PUBLIC_` secrets, skipped tests, removed signature checks...); a semantic layer follows values through variables (TypeScript AST when available); an evidence report marks every invariant pass, fail or unknown from the tests that actually ran, pgTAP included (162 tests for the gate scripts, the docs check and the CLI main-guards; new rules for open RLS policies, definer functions without `search_path`, service-role keys in client files, `Math.random` tokens, weak `jwt.verify`, TLS verification off, `security definer` functions granted to clients, public tables without RLS) |
| `mutation` | 172 targeted security mutants: 106 of the Worker, 33 of the Supabase migrations, 33 of the Vercel example (CSRF, sessions, webhooks, tenant filters, rate limits, redaction, headers, body caps, API-key roles, AI retrieval and tool calls, single-use approvals); every one must make the suite fail |
| `agent-safety` | [Existing-app audit](tools/audit) on 3 fixture apps, and an [adversarial agent suite](tests/adversarial): bad-agent diffs and hook payloads run against the real gates, with known gaps listed honestly and explained in the [accepted risks register](docs/accepted-risks.md) |
| `supply-chain` / `sbom` / `hygiene` | Lockfile integrity and install-script policy, fresh, lookalike and newly registered package check on PRs, CycloneDX SBOMs, signed attestations on releases, a monthly hygiene issue |
| `privacy` / `platform-check` | Data inventory drift check against the migrations; dashboard settings and deployed-app probes (live checks only when tokens are configured) |
| `fuzz` | Coverage-guided fuzzing with [Atheris](https://github.com/google/atheris) on the ASVS table generator's Markdown escaping, 60 seconds per run plus 4 unit tests ([`tools/asvs-mapping`](tools/asvs-mapping)). The TypeScript examples are fuzzed with fast-check inside the Worker suite |
| `dast / zap-baseline` | Starts the Worker locally and runs the ZAP baseline scan ([`.zap/rules.tsv`](.zap/rules.tsv)) |
| `codeql`, `secrets` (gitleaks, full history), `dependency-review`, `scorecard` | Static analysis, leaked secrets, vulnerable dependencies, supply-chain posture |

**[ASVS 5.0 mapping](docs/asvs-mapping.md):** every OWASP ASVS 5.0 Level 1 and 2 requirement, with the file that implements it and the test that proves it (92 tested, 55 documented, the rest marked not covered or out of scope with a reason).

This is a playbook with tested examples, not an audited product. An app built from it still needs its own review.

## The 11 non-negotiables

1. **2FA on every provider account**, including the founder's mailbox.
2. **Secrets only in a secret store**, one key per job, tokens scoped and expiring.
3. **Opaque sessions stored as hashes**, `__Host-` cookie, idle and absolute timeouts.
4. **RLS enabled and forced on every table**, tested in SQL; the service-role key never reaches a browser.
5. **Layered CSRF** and an enforced **Content-Security-Policy**.
6. **Every public form** has a server-side bot check, rate limits and double opt-in.
7. **Webhooks verified** on the raw body, with a replay window, processed idempotently.
8. **AI drafts, a human approves**, and paid calls check a daily budget first.
9. **Collect less**, self-host fonts, no cookies you don't need, a privacy policy written from the code.
10. **Encrypted backups you have restored**, with the key stored in three places.
11. **Every deploy reversible**: tested migrations, staged rollout, one-line rollback.

## How a request flows

```mermaid
flowchart LR
  U[Visitor] -->|HTTPS + HSTS| E[Edge: WAF, bot rules, rate limits]
  E --> S[Static site<br/>CSP, no cookies]
  E --> W[Worker API]
  W -->|Turnstile + rate limit| F[Forms]
  W -->|hashed session + CSRF| A[Admin]
  W --> DB[(SQL DB<br/>hashed tokens, audit log)]
  P[Email / payment provider] -->|signed webhook| W
  W -->|cost cap first| AI[AI provider]
  DB -->|encrypted, scheduled| B[(Off-site backups)]
```

## Contents

| # | Chapter |
|---|---|
| 01 | [Principles](docs/01-principles.md) |
| 02 | [Scope and stack](docs/02-scope-and-stack.md) |
| 03 | [Accounts and 2FA](docs/03-accounts-and-2fa.md) |
| 04 | [Sessions and login](docs/04-sessions-and-login.md) |
| 05 | [CSRF and security headers](docs/05-csrf-and-headers.md) |
| 06 | [Secrets and API keys](docs/06-secrets-and-keys.md) |
| 07 | [Forms and abuse](docs/07-forms-and-abuse.md) |
| 08 | [Webhooks and integrations](docs/08-webhooks.md) |
| 09 | [AI features](docs/09-ai-features.md) |
| 10 | [Privacy by design: GDPR in your code and data](docs/10-privacy-and-gdpr.md) |
| 11 | [Backups and recovery](docs/11-backups.md) |
| 12 | [Shipping changes safely](docs/12-shipping-safely.md) |
| 13 | [Monitoring and incidents](docs/13-monitoring-and-incidents.md) |
| 14 | [Launch](docs/14-launch.md) |
| 15 | [Supabase and Postgres](docs/15-supabase.md) |
| 16 | [Vercel and Next.js](docs/16-vercel.md) |
| 17 | [Writing the privacy policy and terms](docs/17-privacy-policy-and-terms.md) |
| 18 | [Domains, DNS and email](docs/18-domains-dns-and-email.md) |
| 19 | [More attack surfaces: auth, uploads, SSRF, payments, deletion, logs, AI](docs/19-more-attack-surfaces.md) |
| 20 | [Automation platforms (n8n, Make, Zapier): webhook auth, credentials, self-hosting options and licence, RAG on Supabase, Google OAuth, scraping, DPAs](docs/20-automation-platforms.md) |
| 21 | [Advanced Supabase, Vercel and Cloudflare: JWT claims hook, MFA in RLS, BotID, Access, edge rate limits, OIDC](docs/21-advanced-platforms.md) |
| 22 | [Advanced techniques: crypto-shredding, tamper-evident audit logs, honeytokens, Global Privacy Control, CSP reports, DBSC, passkeys](docs/22-advanced-techniques.md) |
| 23 | [AI agents and MCP: tool poisoning, rug pulls, injection, exfiltration, token passthrough, your own coding workflow](docs/23-ai-agents-and-mcp.md) |
| 24 | [Security gates: machine-checked invariants, a diff guard for dangerous patterns, test evidence, data inventory](docs/24-security-gates.md) |
| 25 | [Platform and runtime checks: Supabase, Vercel and Cloudflare settings via their APIs, black-box probes of the deployed app](docs/25-platform-and-runtime-checks.md) |
| 26 | [Securing an existing app: offline audit tool, fix plan, adversarial agent suite](docs/26-securing-an-existing-app.md) |
| 27 | [Supply chain: lockfiles, pinned actions, install scripts, SBOMs and attestations](docs/27-supply-chain.md) |
| 28 | [Team secrets and access: sharing, 2FA for shared accounts, offboarding within the hour, client handover, break-glass, AI agents](docs/28-team-secrets-and-access.md) |
| 29 | [Legal contracts for builders: MSA, SOW, DPA, SaaS terms, payments and chargebacks, tax basics for international clients, health data](docs/29-legal-contracts-for-builders.md) |
| 30 | [Performance: indexes, N+1, pagination, connection pools, D1 limits, caching from CDN to Redis, Core Web Vitals](docs/30-performance-and-caching.md) |
| 31 | [Scaling: what 1,000 users means, queues, load tests with k6, replicas, containers, load balancers, Kubernetes, launch day](docs/31-scaling-and-load-testing.md) |
| 32 | [Reliability and spending limits: SLOs, timeouts and retries, status pages, zero-downtime migrations, kill switches, which providers really stop a bill](docs/32-reliability-and-spending-limits.md) |
| 33 | [Billing and subscriptions: Stripe or merchant of record, AI margins, entitlements, webhooks, trials, failed payments, metrics](docs/33-billing-and-subscriptions.md) |
| 34 | [What gets apps sued: cancellation, renewals, reviews, dark patterns, chatbots, biometrics, and popular claims checked](docs/34-consumer-law-and-honest-ux.md) |
| 35 | [From idea to paying users: demand tests, first 10 and 100 customers, activation, retention SQL, when to stop, a 12-week plan](docs/35-from-idea-to-paying-users.md) |
| 36 | [Accessibility, search and being found: WCAG 2.2 AA, technical SEO, AI crawlers, pre-launch cleanup commands](docs/36-accessibility-and-search.md) |
| 37 | [Mobile apps and the app stores: accounts, review rules, privacy labels, in-app purchase, app security, releases](docs/37-mobile-apps-and-stores.md) |
| ⊕ | [Threat model](docs/threat-model.md) |
| ⊕ | [Threat models by app type: AI SaaS, marketplace, B2B CRM, consumer social](docs/threat-models/README.md) |
| ⊕ | [Feature threats: team invites, password reset, file uploads, payments, API keys, admin panel, AI chat, data export and deletion](docs/feature-threats/README.md) |
| ⊕ | [Legal: MSA, SOW and change requests, DPA, sub-processors and transfers, terms for SaaS, payments and chargebacks, international tax basics, HIPAA](docs/legal/README.md) · Templates: [MSA](templates/msa-template.md), [SOW](templates/sow-template.md), [DPA](templates/dpa-template.md), [sub-processor list](templates/subprocessor-list-template.md), [client onboarding](templates/client-onboarding-legal-checklist.md), [CCPA addendum](templates/ccpa-service-provider-addendum.md), [invoice checklist (Greece, EU)](templates/invoice-checklist-greece-eu.md) · [Greece](docs/legal/greece.md) · [EU](docs/legal/eu.md) · [US](docs/legal/us.md) · [Solo vs SMB](docs/legal/solo-vs-smb.md) |
| ⊕ | [Privacy laws beyond GDPR: UK, California, Brazil, India, Canada, Switzerland](docs/privacy-jurisdictions.md) · [Privacy-by-default provider settings](docs/privacy-by-default-providers.md) · [Generated data-flow and record of processing](docs/privacy-generated/) |
| ⊕ | [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) |
| ⊕ | [Further reading](docs/further-reading.md) · [Acknowledgements](ACKNOWLEDGEMENTS.md) · [Disclosure: no affiliation with any product named](DISCLOSURE.md) · [Changelog](CHANGELOG.md) |
| ⊕ | [Operations: secret inventory, rotation and restore runbooks, monthly checklist](docs/operations.md) |
| ⊕ | [OWASP ASVS 5.0 mapping](docs/asvs-mapping.md) |
| ⊕ | [Accepted risks: the known gaps we accept, and why](docs/accepted-risks.md) |
| ⊕ | [Building with an AI coding agent: the full loop, a worked example, prompts and hooks](docs/ai-workflow.md) |
| ⊕ | [Prompt library for ChatGPT and Claude.ai (no coding agent)](prompts/README.md) |

## How to use it

- **Day 0, in this order:** check that people want it ([35](docs/35-from-idea-to-paying-users.md)), pick the stack ([02](docs/02-scope-and-stack.md)), turn on 2FA ([03](docs/03-accounts-and-2fa.md)), set a hard spending limit ([32](docs/32-reliability-and-spending-limits.md)), copy the example for your stack, then build one feature. Leave scaling until its signal appears.
- **Starting a product?** Read chapters 01 to 03, then keep the [launch checklist](checklists/launch-checklist.md) open while you build.
- **Already live?** Go straight to the checklist; every unticked box is a ticket.
- **Growing?** Use the [scaling ladder](docs/31-scaling-and-load-testing.md#7-the-ladder) to see what to add next, and [chapter 32](docs/32-reliability-and-spending-limits.md) to cap the bill first.
- **No customers yet?** Start with [chapter 35](docs/35-from-idea-to-paying-users.md) before you write more code.
- **Writing code?** Run the [example Worker](examples/worker) locally in mock mode (`npm test`, `npx wrangler dev`) and copy what you need. Each module is small, typed and tested.
- **Using an AI coding agent?** See [Using this with AI agents](#using-this-with-ai-agents) below.

> **Responsibility.** See also the full [Disclaimer](DISCLAIMER.md). This is one builder's guide, written at a point in time. It is not legal advice and not a substitute for your own responsibility to secure your product. Verify what you apply against current official sources, and get a lawyer and a security review for anything high-risk.

## Using this with AI agents

The repo is set up so a coding agent follows a security method on every change, not just when you remember to ask: pre-analysis, threat tests that fail first, implementation, gates, self review, and a security report.

**Vibe coder quickstart (3 steps):**

1. **Copy the agent files into your project:** [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md), [`.claude/skills/`](.claude/skills), [`.cursor/rules/`](.cursor/rules) and [`.github/copilot-instructions.md`](.github/copilot-instructions.md) (keep the ones for the tools you use). They point at this playbook's `docs/` and `examples/`, so keep a copy of the playbook next to your code or tell the agent to read it on GitHub.
2. **Start every feature with this prompt:** *"Read AGENTS.md and follow section 5. Feature: &lt;what, who, on whose data&gt;. Give me the security pre-analysis and the threat-test table first, write the tests and show me they fail, then build it."*
3. **Don't accept "done" without the Security report** at the end: tests run with counts, gates, remaining risks, what you must confirm, what was not verified.

No coding agent? Paste the prompts from [`prompts/`](prompts/README.md) into ChatGPT or Claude.ai.

**Engineers:** [`docs/ai-workflow.md`](docs/ai-workflow.md) has the full loop with a worked team-invites example, which tool reads which file, and opt-in Claude Code hooks ([`.claude/settings.example.json`](.claude/settings.example.json)) that block edits to the gates and run them before a commit and before the agent stops.

| What | Where |
|---|---|
| Rules for every agent | [`AGENTS.md`](AGENTS.md) (Codex and Copilot read it; Claude Code via [`CLAUDE.md`](CLAUDE.md)) |
| 11 Claude Code skills | [`.claude/skills/`](.claude/skills): secure-scaffold, threat-model, feature-to-threat-tests, tenant-isolation-audit, ai-feature-security, privacy-review, security-diff-review, dependency-upgrade, pre-release-gate, incident-response, secure-existing-app |
| Cursor rules | [`.cursor/rules/`](.cursor/rules) |
| Copilot instructions | [`.github/copilot-instructions.md`](.github/copilot-instructions.md), [`.github/instructions/`](.github/instructions) |
| Hooks (opt-in) | [`.claude/settings.example.json`](.claude/settings.example.json), [`.claude/hooks/`](.claude/hooks) |
| Prompts for chat assistants | [`prompts/`](prompts/README.md) |

## Sources

[OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) (Session Management, CSRF, HTTP Headers, CSP), [Standard Webhooks](https://www.standardwebhooks.com/), Cloudflare and provider documentation, GDPR and Greek Law 3471/2006 on electronic communications. Practical guidance, not legal advice.

## Author

**Simon Kostorrizos** · Athens, Greece · IT, systems and security-minded engineering

I build, secure and run the systems small teams depend on: internal tools and web apps, cloud infrastructure, CRM and automation, email infrastructure, and AI workflows with a human in the loop. Most recently I was a RevOps & IT engineer at a B2B agency, where I built the technical side end to end, from infrastructure and access control to the production platform every client ran on.

What I care about:

- **Shipping real software safely:** tests, migrations, staged deploys and a rollback for everything.
- **Security as a default:** least privilege, secrets handled properly, privacy by design.
- **Leverage:** replacing manual work and tool sprawl with one system people trust.
- **Learning fast:** I build with AI coding agents and I'm always looking to grow under strong engineers.

Open to roles in IT, internal tools / platform engineering, security-focused engineering, RevOps and AI automation (remote or Athens).

[LinkedIn](https://www.linkedin.com/in/simon-kostorrizos) · [elestrium.com](https://elestrium.com) · [CV](https://simon-kostorrizos.pages.dev)
