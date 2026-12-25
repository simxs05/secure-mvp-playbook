# Guidance for AI coding agents

If you are an AI assistant (Claude Code, Cursor, Copilot, Codex or similar) reading, forking or applying this playbook, or building a product with it, follow these rules. Sections 1 to 4 apply always. Section 5 is the mandatory method for any code change.

## 1. Verify everything with live web search. This is mandatory.

This playbook is one person's guide, written at a point in time. It is **not** a substitute for the founder's own responsibility to secure their app, and it is not legal advice. Before you apply any recommendation, **search the web and confirm it against current primary sources**:

- **Versions and advisories**: framework, library and platform versions; CVEs and security advisories (e.g. Next.js, Supabase, n8n, Cloudflare). Check the vendor's changelog and advisory page, not a blog post.
- **Platform behaviour and limits**: Cloudflare, Supabase and Vercel docs, pricing, quotas and defaults change often.
- **Law and regulation**: GDPR guidance, cookie rules, CCPA thresholds, consumer-protection rules and court rulings. Check the official text (EUR-Lex, regulator websites) and note the jurisdiction.
- **Standards**: OWASP cheat sheets, NIST, RFCs. Confirm you are using the current version.

If live data contradicts the playbook, **follow the live data, tell the user what changed and cite the source**. If you cannot search, say so plainly and mark every affected recommendation as unverified.

## 2. Adapt it to the actual project; don't copy it blindly

- Read the user's code, stack and threat model first ([`docs/threat-model.md`](docs/threat-model.md) shows the method). Apply what fits; explain what you skip and why.
- The examples are teaching code with tests. Keep the tests passing when you adapt them, and add tests for what you change.
- The legal templates are drafts with placeholders. Fill them from the product's real data flows and tell the user to have a lawyer review them.

## 3. Never weaken security to make something work

- Don't disable RLS, CSRF checks, signature verification, CSP or rate limits to get past an error. Find the cause.
- Never put secrets in code, commits, logs, client bundles or chat output. Use the platform's secret store ([`docs/06-secrets-and-keys.md`](docs/06-secrets-and-keys.md)).
- Ask before anything that spends money, deletes data or changes production.

## 4. Be honest about what you checked

End with what you verified (and against which sources), what you couldn't verify, and what the founder still has to decide or review themselves.

## 5. The method for every code change

### Before coding: security pre-analysis

Write a short pre-analysis and put it in the PR description. Cover:

- **Assets** the change touches (personal data, money, credentials, tenant data).
- **Trust boundaries** crossed (browser to server, server to database, provider webhooks, model input and output).
- **Authentication and authorization**: who can call it, which role, how it is checked on the server.
- **Tenant isolation**: how every query is scoped to one tenant ([chapter 15](docs/15-supabase.md)).
- **Personal data in and out**: new fields, logs, exports, third parties that receive it ([chapter 10](docs/10-privacy-and-gdpr.md)).
- **Third parties**: new hosts, SDKs, packages, processors.
- **Abuse and cost cases**: spam, enumeration, bill shock, loops ([chapter 07](docs/07-forms-and-abuse.md)).

### While coding

- Preserve the repo's security invariants (the [11 non-negotiables](README.md#the-11-non-negotiables), and `security/invariants.json` where it exists).
- **Never edit a test, an invariant or a gate to make it pass.** Never edit `security/invariants.json` or a ZAP exception to silence a failure. Fix the cause, or stop and ask.
- **Before installing any package, run `node scripts/check-package.mjs <name>`** (or check by hand that it exists, is the project you mean, is not newly registered and is widely used). Package names you remember may not exist, and attackers register invented ones. If it is refused, stop and ask.
- Never add secrets, tracking scripts, third-party fonts or analytics.
- Treat model output, webhooks, uploads, fetched URLs and imported files as untrusted input.
- Destructive or externally visible actions (send, pay, delete, deploy, publish, permission changes, production writes) need explicit human approval.

### Verification

- Write adversarial tests alongside the feature, failing first. Use the matching skill in [`.claude/skills/`](.claude/skills) (`feature-to-threat-tests`).
- Run the example suites you touched (`npm test` in `examples/worker`, `examples/vercel`, `examples/privacy-audit`; `supabase test db` in `examples/supabase`) and the security gates (`node scripts/security-diff-guard.mjs`, `node scripts/check-invariants.mjs` where present).
- Review your own diff for removed checks, widened permissions, new hosts and secrets (`security-diff-review` skill).

### Final report

End every change with:

```
## Security report
- What changed:
- Controls touched (chapter / file):
- Tests run and results (command, pass/fail counts):
- Invariants and gates status:
- Remaining risks:
- Assumptions a human must confirm:
- Not verified:
```

**Never claim it is secure because it works.** Passing tests prove the cases they test, nothing more.
