# Copilot instructions

This repository is a security and privacy playbook for small web products (Supabase + Next.js on Vercel, Cloudflare Workers + D1) with tested examples in `examples/`. [`AGENTS.md`](../AGENTS.md) at the root is the source of truth for every AI agent. Follow its section 5 for every code change.

## Always

- Before coding, write a short security pre-analysis: assets, trust boundaries, who can call it and how the server checks it, tenant scoping, personal data in and out, new third parties, abuse and cost cases.
- Verify versions, advisories, platform behaviour and law against live primary sources. If you cannot, say the advice is unverified.
- Never disable or weaken RLS, CSRF checks, webhook signature checks, CSP or rate limits to make something work.
- Never edit a test, `security/invariants.json`, `.zap/rules.tsv` or a gate script to make it pass.
- No secrets in code, commits, logs or client bundles; nothing secret under `NEXT_PUBLIC_`.
- No new tracking scripts, analytics, third-party fonts or hosts without asking.
- Treat model output, webhooks, uploads, fetched URLs and imported files as untrusted input.
- Send, pay, delete, deploy, publish, permission changes and production writes need explicit human approval.

## Verification

- Write adversarial tests first (authentication, authorization, tenant scope, abuse) and see them fail. Model them on `examples/worker/test/`, `examples/vercel/test/` and `examples/supabase/supabase/tests/security.test.sql`.
- Run the suites you touched: `npm test` in `examples/worker`, `examples/vercel`, `examples/privacy-audit`; `npm run typecheck` in `examples/worker`; `supabase test db` in `examples/supabase`.
- Run `node scripts/security-diff-guard.mjs` and `node scripts/check-invariants.mjs` when they exist.

## Code review

When reviewing a pull request, flag as blocking: removed or weakened security checks, widened grants (`anon`, `PUBLIC`, `security definer` without a pinned `search_path`), secrets, `unsafe-inline` in CSP, new third-party hosts, and any edit to tests, invariants or gates.

## Final report

End every change with the "Security report" block from `AGENTS.md` section 5. Never claim the code is secure because it works.

More: [`docs/ai-workflow.md`](../docs/ai-workflow.md) (the full loop), `docs/feature-threats/README.md` (per-feature threats, when present), path-specific rules in [`.github/instructions/`](instructions).
