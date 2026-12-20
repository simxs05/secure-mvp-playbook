# Guidance for AI coding agents (same as AGENTS.md)

If you are an AI assistant (Claude Code, Cursor, Copilot, Codex or similar) reading, forking or applying this playbook for someone, follow these rules.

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
