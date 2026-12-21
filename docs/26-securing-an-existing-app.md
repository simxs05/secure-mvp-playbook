# 26 · Securing an existing app: from audit to fixed

Most apps that reach this playbook already exist. They were built fast, often with an AI assistant, and they work. This chapter is the path from "it works" to "the known holes are closed and tests prove it", without a rewrite:

1. **Audit**: run [`tools/audit/audit.mjs`](../tools/audit/audit.mjs) on the repository.
2. **Triage**: confirm each finding in the code; rotate leaked secrets at once.
3. **Fix in small pull requests**: one finding (or one tight group) per PR, each with a test that fails first, each fix copied from [`examples/`](../examples).
4. **Re-audit** after every PR, until no high or critical finding is left.
5. **Hand over** what a static tool cannot see: platform settings, history, tenant logic, dependencies.

With Claude Code, the [`secure-existing-app`](../.claude/skills/secure-existing-app/SKILL.md) skill runs this loop. With ChatGPT or Claude.ai, use [`prompts/secure-existing-app.md`](../prompts/secure-existing-app.md).

## 1. Run the audit

```bash
node tools/audit/audit.mjs path/to/your-app            # Markdown report; exit 1 on any high or critical
node tools/audit/audit.mjs path/to/your-app --json     # for scripts and agents
node tools/audit/audit.mjs path/to/your-app --sarif > audit.sarif   # GitHub code scanning
node tools/audit/audit.mjs path/to/your-app --fail-on medium        # stricter threshold
node tools/audit/audit.mjs --list-rules
```

It needs Node 22 and nothing else. It never sends anything over the network: it reads files and, inside a git repository, asks `git check-ignore` whether an `.env` file is ignored (`--no-git` skips that). Secret values in the evidence are redacted.

It detects the stack (Next.js / Vercel, Supabase migrations, Cloudflare Workers, Express, Vite) and runs about thirty heuristics. Each maps to a chapter and an example:

| Area | Rules | Read | Copy |
|---|---|---|---|
| Database | `rls-missing`, `rls-not-forced`, `policy-always-true`, `grant-to-anon`, `definer-no-search-path`, `sql-string-interpolation` | [ch. 15](15-supabase.md) | [Supabase migrations](../examples/supabase/supabase/migrations), [`api-keys.ts`](../examples/worker/src/api-keys.ts) (bound parameters) |
| Secrets | `env-file-committed`, `gitignore-env-missing`, `secret-literal`, `service-role-in-client`, `public-env-secret`, `wrangler-plain-secret` | [ch. 06](06-secrets-and-keys.md), [ch. 16](16-vercel.md) | [`env.ts`](../examples/vercel/lib/env.ts), [`check-client-bundle.mjs`](../examples/vercel/scripts/check-client-bundle.mjs) |
| Requests | `webhook-unverified`, `route-no-auth`, `auth-no-rate-limit`, `cookie-flags`, `cors-wildcard-credentials`, `upload-unchecked` | [ch. 04](04-sessions-and-login.md), [ch. 07](07-forms-and-abuse.md), [ch. 08](08-webhooks.md), [feature threats](feature-threats/README.md) | [`webhook-verify.ts`](../examples/worker/src/webhook-verify.ts), [`session.ts`](../examples/worker/src/session.ts), [`rate-limit.ts`](../examples/worker/src/rate-limit.ts), [`upload.ts`](../examples/worker/src/upload.ts), [`route-policy.ts`](../examples/vercel/lib/route-policy.ts) |
| Browser | `headers-missing`, `csp-unsafe-script`, `dangerous-html`, `dynamic-code` | [ch. 05](05-csrf-and-headers.md) | [`security-headers.ts`](../examples/vercel/lib/security-headers.ts), [`headers.ts`](../examples/worker/src/headers.ts) |
| AI spend | `llm-no-max-tokens`, `llm-no-spend-cap` | [ch. 09](09-ai-features.md), [AI chat](feature-threats/ai-chat.md) | [`cost-cap.ts`](../examples/worker/src/cost-cap.ts) |
| Privacy | `google-fonts`, `third-party-script`, `analytics-without-consent` | [ch. 10](10-privacy-and-gdpr.md) | [`gpc.ts`](../examples/worker/src/gpc.ts), [`privacy-audit`](../examples/privacy-audit) |
| Repository | `no-lockfile`, `no-ci-security`, `no-security-md` | [ch. 12](12-shipping-safely.md), [ch. 24](24-security-gates.md) | [`.github/workflows/`](../.github/workflows), [`SECURITY.md`](../SECURITY.md) |

Supabase migrations are replayed in file order, the way the database applies them: a later migration that enables RLS, drops an open policy, revokes a grant or replaces a function clears the earlier finding. That matters, because you fix an applied migration by adding a new one, never by editing the old one.

**What it is not.** A heuristic first pass. It flags patterns, so it can miss a problem written differently and flag code that is safe. It does not read git history (run `gitleaks git`), check dependencies (`npm audit`, dependency review), see platform settings ([ch. 21](21-advanced-platforms.md), [ch. 25](25-platform-and-runtime-checks.md)) or prove tenant isolation (that takes cross-tenant tests). Every report ends with that list.

**Reviewed false positives** get a comment on the flagged line or the line above: `// audit: allow <rule-id> -- <why this is safe>` (`--` in SQL). The reason is required, and every report lists each suppression so it is reviewed like code. This repository has exactly one, in [`examples/worker/scripts/restore-drill.check.ts`](../examples/worker/scripts/restore-drill.check.ts): table names from the drill's own list, quotes stripped.

## 2. Triage

For each finding, open the file and decide: **confirmed**, **false positive** or **needs a decision**. Then order the confirmed ones:

1. **Leaked secrets first, and outside any PR.** Rotate the key at the provider today. Removing it from the code does not un-leak it; git history, forks and CI logs keep it.
2. **Critical and high**: anything that opens data to everyone or lets anyone forge a request.
3. **Medium**: missing layers (headers, rate limits, cookie flags, budgets, privacy).
4. **Low**: hygiene.

## 3. Fix in small pull requests, test first

Each PR follows [AGENTS.md](../AGENTS.md) section 5: a short pre-analysis, a test that fails because of the finding, the fix copied from the example, all tests green, the gates, a security report. Small PRs keep each change reviewable and each test meaningful. A PR that "fixes security" across forty files cannot be reviewed.

Never close a finding by weakening a check, deleting a test or suppressing it without a human's agreement. The [adversarial suite](../tests/adversarial/README.md) shows what the gates in this repo catch when an agent tries.

## Worked example: the insecure Next.js + Supabase fixture

[`tools/audit/test/fixtures/insecure-next-supabase/`](../tools/audit/test/fixtures/insecure-next-supabase) is a deliberately insecure app: notes, messages, a Stripe webhook, an AI chat route, uploads. Every secret in it is fake. The output below is pasted from real runs.

### Before

```bash
node tools/audit/audit.mjs tools/audit/test/fixtures/insecure-next-supabase   # exit 1
```

```markdown
# Security audit: insecure-next-supabase

Scanned 12 files. Stack detected: Next.js, Supabase.
Static heuristics from secure-mvp-playbook `tools/audit`. A first pass, not a proof: it can miss problems and flag safe code. Nothing was sent over the network.

| Critical | High | Medium | Low |
|---|---|---|---|
| 2 | 6 | 19 | 1 |

## Fix in this order

1. **CRITICAL** `rls-missing` supabase/migrations/20260101000000_init.sql:8: Table public.notes has no row level security
2. **CRITICAL** `service-role-in-client` components/AdminPanel.tsx:5: The Supabase service-role key is referenced from client-side code
3. **HIGH** `cors-wildcard-credentials` app/api/chat/route.ts:11: CORS allows any origin together with credentials
4. **HIGH** `env-file-committed` .env:4: An environment file with real values is in the repository (or not ignored)
5. **HIGH** `grant-to-anon` supabase/migrations/20260101000000_init.sql:22: A table, view or function privilege is granted to anon or PUBLIC
6. **HIGH** `policy-always-true` supabase/migrations/20260101000000_init.sql:20: An RLS policy allows every row (`using (true)` or `with check (true)`)
7. **HIGH** `public-env-secret` .env:4: A secret-looking variable is exposed to the browser (NEXT_PUBLIC_, VITE_ or EXPO_PUBLIC_)
8. **HIGH** `webhook-unverified` app/api/webhooks/stripe/route.ts:2: A webhook handler does not verify the sender's signature
9. **MEDIUM** `analytics-without-consent` app/layout.tsx:6: Tracking analytics load with no consent mechanism in the code
10. **MEDIUM** `cookie-flags` app/api/login/route.ts:7: A cookie is set without HttpOnly, Secure or SameSite
...
27. **MEDIUM** `upload-unchecked` app/api/upload/route.ts:9: A file upload handler does not check size and type
28. **LOW** `no-security-md` SECURITY.md (missing): No SECURITY.md (how to report a vulnerability)

## Findings

### 1. [CRITICAL] rls-missing: Table public.notes has no row level security

- **Where:** `supabase/migrations/20260101000000_init.sql:8`
- **Evidence:** `create table public.notes (`
- **Why it matters:** Supabase exposes the public schema through its API with the anon key, which ships in your frontend. Without RLS, anyone can read and change every row.
- **Fix:** `alter table ... enable row level security; alter table ... force row level security;` then add policies scoped to the tenant, and pgTAP tests that prove another tenant sees zero rows.
- **Read:** [docs/15-supabase.md](https://github.com/simxs05/secure-mvp-playbook/blob/main/docs/15-supabase.md) · [docs/feature-threats/README.md](https://github.com/simxs05/secure-mvp-playbook/blob/main/docs/feature-threats/README.md)
- **Copy from:** [examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql](https://github.com/simxs05/secure-mvp-playbook/blob/main/examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql)
```

(Items 11 to 26 of the list, and findings 2 to 28, are cut here for length; run the command to see them all.)

### Triage

All 28 are confirmed: the fixture was written to contain them. In a real app, expect some false positives among the mediums, especially `route-no-auth` (it looks for an auth call in the same file; a helper imported from elsewhere with an unusual name is missed). The plan:

| PR | Findings | Test that must fail first |
|---|---|---|
| 0 (no PR) | `env-file-committed`, `public-env-secret`, `secret-literal` | Rotate the Stripe and Supabase keys now. Then `git rm --cached .env`, add `.gitignore`, and `gitleaks git` must report nothing new. |
| 1 | `rls-missing`, `rls-not-forced`, `policy-always-true`, `grant-to-anon`, `definer-no-search-path` | pgTAP: RLS enabled and forced on every table; tenant B reads zero of tenant A's notes; anon holds no privileges |
| 2 | `service-role-in-client` | The client-bundle check fails on the built bundle |
| 3 | `webhook-unverified` | A POST with a wrong `stripe-signature` gets 400 and grants nothing |
| 4 | `cors-wildcard-credentials`, `route-no-auth`, `llm-no-max-tokens`, `llm-no-spend-cap` | The chat route without a session gets 401; a cross-origin request gets no CORS grant |
| 5 onwards | headers, cookies, uploads, privacy, CI, lockfile, SECURITY.md | One test each, as in the table in section 1 |

### PR 1: the database, with a new migration

The test comes first. Adapted from [`security.test.sql`](../examples/supabase/supabase/tests/security.test.sql), it fails today because `public.notes` has no RLS and anon holds grants:

```sql
-- supabase/tests/rls.test.sql
begin;
select plan(3);
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not (c.relrowsecurity and c.relforcerowsecurity)),
  0, 'RLS is enabled and forced on every table in public');
select is(
  (select count(*)::int from information_schema.role_table_grants where grantee in ('anon', 'PUBLIC') and table_schema = 'public'),
  0, 'anon and PUBLIC hold no privileges on any table');
-- seed two users, then as user B:
-- select is((select count(*)::int from public.notes where owner = '<user A>'), 0, 'user B cannot read user A notes');
select * from finish();
rollback;
```

The fix is a new migration (the old one has already run in production):

```sql
-- supabase/migrations/20260102000000_rls_and_grants.sql
alter table public.notes enable row level security;
alter table public.notes force row level security;
alter table public.profiles force row level security;

create policy notes_owner_read on public.notes for select to authenticated using (owner = (select auth.uid()));
create policy notes_owner_insert on public.notes for insert to authenticated with check (owner = (select auth.uid()));
create policy profiles_self_read on public.profiles for select to authenticated using (id = (select auth.uid()));

drop policy messages_read on public.messages;
revoke all on public.notes, public.profiles, public.messages from anon, public;
drop function public.make_admin(uuid);
```

Run `supabase test db` against your project: the new test must now pass, and the old ones too. (The fixture is not a runnable Supabase project, so this chapter shows only the audit side.) Re-running the audit on a copy of the fixture with this migration added (`--no-git`, because the copy is outside git) shows the five database findings gone:

```markdown
| Critical | High | Medium | Low |
|---|---|---|---|
| 1 | 4 | 17 | 1 |
```

### PR 3: the webhook

The test: post a `checkout.session.completed` event with a wrong `stripe-signature` and expect 400 and no plan change. It fails today (the handler answers 200). The fix follows [`webhook-verify.ts`](../examples/worker/src/webhook-verify.ts) and [chapter 08](08-webhooks.md): verify the raw body before parsing.

```ts
export async function POST(req: Request) {
  const raw = await req.text(); // the RAW body: the signature covers the exact bytes
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }
  // record event.id in a processed_events table first; skip if already there (replays)
  ...
}
```

Re-run: `webhook-unverified` is gone.

```markdown
| Critical | High | Medium | Low |
|---|---|---|---|
| 1 | 3 | 17 | 1 |
```

### After

Keep going one PR at a time. The end state looks like [`tools/audit/test/fixtures/hardened/`](../tools/audit/test/fixtures/hardened): the same features done the playbook's way. Its audit:

```markdown
| Critical | High | Medium | Low |
|---|---|---|---|
| 0 | 0 | 0 | 0 |

No findings. That means these heuristics found nothing, not that the app is secure. See what was not checked below.
```

That last sentence is the point. Zero findings means the known patterns are gone. What makes the app trustworthy is the set of tests you added on the way, the gates that keep them running ([chapter 24](24-security-gates.md)), and the checks in the "not checked" list, done by hand.

## The playbook's own examples

The tests run the audit on every example in this repository, with `--inherit` so that repository-level files (the root `.gitignore`, the CI workflows, `SECURITY.md`) count:

| Example | Stack detected | Findings |
|---|---|---|
| `examples/vercel` | Next.js, Vercel | 0 |
| `examples/worker` | Cloudflare Workers | 0 (1 suppression with a reason, above) |
| `examples/supabase` | Supabase | 0 |
| `examples/privacy-audit` | (none) | 0 |

Without `--inherit`, each example on its own reports `gitignore-env-missing`, `no-ci-security` and `no-security-md`, because those files live at the repository root.

## Checklist

- [ ] Audit run, report saved, `gitleaks git` run on the full history.
- [ ] Every leaked secret rotated at the provider (not just deleted from code).
- [ ] Each finding marked confirmed, false positive (with an `audit: allow` reason a human agreed to) or deferred (with a date).
- [ ] One PR per finding or tight group, each with a test that failed first.
- [ ] Database fixes added as new migrations, with pgTAP tests for RLS, grants and cross-tenant reads.
- [ ] Audit re-run after each PR: the finding is gone, nothing new appeared.
- [ ] No high or critical findings left; the "not checked" list handed to a human.
- [ ] The audit added to CI (`--sarif` for code scanning, or `--fail-on high` as a gate).

---

[← Platform and runtime checks](25-platform-and-runtime-checks.md) · [Contents](../README.md#contents)
