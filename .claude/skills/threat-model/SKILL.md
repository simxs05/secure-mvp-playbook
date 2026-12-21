---
name: threat-model
description: Use when asked to threat model a codebase or product, before a large feature, before an audit, or when someone asks "what could go wrong" or "is this app secure". Produces a project-specific STRIDE table with confirmed, suspected and unverified findings, each tied to file:line evidence and a control chapter. Do not use for a single small diff (use security-diff-review).
---

# threat-model

Follow [AGENTS.md](../../../AGENTS.md) section 5. Read [`docs/threat-model.md`](../../../docs/threat-model.md) first: it shows the method on this repo's own examples.

## Inputs

- The target: a whole repo, a service, or a planned feature described in words.
- The app type, if known (AI SaaS, marketplace with payments, B2B CRM, consumer social).
- Any existing threat model, security doc or incident history in the target repo.

## Files to inspect

In the target project, find and read:

- Routes and handlers (`app/`, `pages/api/`, `src/index.ts`, `middleware.ts`).
- Schema and migrations (`supabase/migrations/`, `migrations/*.sql`), RLS policies, grants.
- Auth and session code, role checks, admin paths.
- Env and secret handling (`.env.example`, `lib/env.ts`, `src/env.ts`, `wrangler.toml`, `vercel.json`).
- Storage buckets, upload handlers, outbound fetch code.
- Webhook receivers and third-party SDKs (`package.json`).
- Model calls, tool definitions and MCP configs.

In this playbook, use as references:

- [`docs/threat-model.md`](../../../docs/threat-model.md) (STRIDE table and method).
- [`docs/threat-models/README.md`](../../../docs/threat-models/README.md) and the closest profile: [`ai-saas.md`](../../../docs/threat-models/ai-saas.md), [`marketplace-payments.md`](../../../docs/threat-models/marketplace-payments.md), [`b2b-crm.md`](../../../docs/threat-models/b2b-crm.md), [`consumer-social.md`](../../../docs/threat-models/consumer-social.md).
- `docs/feature-threats/README.md` (when present) for per-feature threats such as invites, uploads, payments.
- [`docs/asvs-mapping.md`](../../../docs/asvs-mapping.md) to name the requirement a control satisfies.

## Threats to consider

Walk STRIDE over every asset and trust boundary:

- **Spoofing**: weak sessions, magic links read by scanners, webhook senders not verified, MCP token passthrough ([chapters 04](../../../docs/04-sessions-and-login.md), [08](../../../docs/08-webhooks.md), [23](../../../docs/23-ai-agents-and-mcp.md)).
- **Tampering**: missing CSRF, RLS without `with check`, mass assignment, edited audit rows ([05](../../../docs/05-csrf-and-headers.md), [15](../../../docs/15-supabase.md), [22](../../../docs/22-advanced-techniques.md)).
- **Repudiation**: no audit log for admin and money actions ([13](../../../docs/13-monitoring-and-incidents.md)).
- **Information disclosure**: cross-tenant reads (IDOR), secrets in client bundles, personal data in logs, user enumeration ([06](../../../docs/06-secrets-and-keys.md), [16](../../../docs/16-vercel.md), [19](../../../docs/19-more-attack-surfaces.md)).
- **Denial of service and cost**: unthrottled forms, paid API loops, email bombing ([07](../../../docs/07-forms-and-abuse.md), [09](../../../docs/09-ai-features.md)).
- **Elevation of privilege**: service-role key reachable, definer functions without pinned `search_path`, prompt injection driving tools ([15](../../../docs/15-supabase.md), [23](../../../docs/23-ai-agents-and-mcp.md)).

## Steps

1. Inventory: list assets, actors, entry points and trust boundaries. Write them down before judging anything.
2. Pick the closest app-type profile and copy its rows as a starting list.
3. For each entry point, walk STRIDE and record a finding only with evidence.
4. Assign each finding a status:
   - **confirmed**: you read the code and can cite `file:line`.
   - **suspected**: the pattern suggests it but you could not prove it.
   - **unverified**: you could not inspect it (no access, external config, runtime only).
5. Assign severity (critical, high, medium, low) by impact times likelihood, and name the control chapter.
6. For each confirmed or suspected high finding, propose the test that would prove the fix (hand it to `feature-to-threat-tests`).
7. List everything you did not inspect.

## Tests to write and run

A threat model does not ship code, but every high finding needs a named test. Model them on existing ones:

- Cross-tenant read: `'tenant A cannot read tenant B documents'` in [`examples/supabase/supabase/tests/security.test.sql`](../../../examples/supabase/supabase/tests/security.test.sql).
- Enumeration: `"gives the same answer for new and existing emails (no enumeration)"` in [`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts).
- Secret exposure: `"fails on a service-role JWT and prints file:line without the key"` in [`examples/vercel/test/bundle-check.test.ts`](../../../examples/vercel/test/bundle-check.test.ts).

If you ran any existing suites while modelling, report the command and the pass/fail counts.

## Failure criteria

- A finding marked confirmed without `file:line` evidence fails.
- Claiming the app has no vulnerabilities fails. Say what was checked, not that it is safe.
- A model with no "not inspected" list fails.

## Report format

```
## Threat model: <target>
Scope and assumptions:
Assets / actors / trust boundaries:

| # | Threat (STRIDE) | Entry point | Status | Severity | Evidence (file:line) | Control (chapter) | Proposed test |
|---|---|---|---|---|---|---|---|

Not inspected:
Next steps (ordered by severity):
```

End with the Security report block from AGENTS.md section 5.
