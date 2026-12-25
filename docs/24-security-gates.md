# 24 · Security gates: invariants, a diff guard and evidence that CI can check

The earlier chapters say what to do. This one makes the most important rules machine-checked, so a change cannot quietly undo them. That matters more once an AI coding agent writes part of your code ([chapter 23](23-ai-agents-and-mcp.md)): an agent that hits an error will sometimes "fix" it by turning RLS off, skipping a test or adding `'unsafe-inline'` to the CSP, and then describe the change as a small fix. A human reviewer can miss that in a long diff. A script does not get tired.

This repo has four gates, all plain Node scripts with no dependencies. The first three run in [`.github/workflows/security-gates.yml`](../.github/workflows/security-gates.yml), the mutation run in [`.github/workflows/mutation.yml`](../.github/workflows/mutation.yml):

| Gate | Script | What it checks | When it runs |
| --- | --- | --- | --- |
| Invariants | [`scripts/check-invariants.mjs`](../scripts/check-invariants.mjs) | Every rule in [`security/invariants.json`](../security/invariants.json) names tests that really exist, with the exact title, and are not skipped | Every push and pull request |
| Diff guard | [`scripts/security-diff-guard.mjs`](../scripts/security-diff-guard.mjs) | The lines a pull request adds (and some it removes) contain no known dangerous pattern | Every pull request |
| Evidence | [`scripts/security-evidence.mjs`](../scripts/security-evidence.mjs) | Runs the test suites, then reports each invariant as pass, fail or unknown, with the commit and date | Every push and pull request; the report is uploaded as the `security-evidence` artifact |
| Mutation | [`scripts/mutate-security.mjs`](../scripts/mutate-security.mjs) | Removes or weakens one security control at a time in the Worker, Supabase and Vercel examples and requires the test suite to fail every time | Weekly, on demand, and on pull requests that change the Worker source or tests. Every push checks that the mutant list still matches the code (`--check`) |

Run them locally before you push:

```bash
node scripts/check-invariants.mjs
node scripts/security-diff-guard.mjs              # compares with origin/main; --base <ref> for another branch
node scripts/security-diff-guard.mjs --worktree   # also scans uncommitted changes and new untracked files
node --test scripts/test/*.test.mjs               # the gates' own tests
node scripts/mutate-security.mjs                  # mutation run (needs npm ci in examples/worker; about 2 minutes)
```

## 1. Invariants: rules that name their tests

**What goes wrong.** A rule written only in a document ("every table has RLS") is checked once, by whoever wrote it. Six months later a migration adds a table, nobody re-reads the document, and the rule is false. Or the test that proved it gets renamed, deleted or skipped, and nobody notices that the rule now has no proof.

**The fix.** [`security/invariants.json`](../security/invariants.json) lists 31 invariants. Each one has an `id`, a `title`, a `rationale`, a `severity`, the [ASVS 5.0](asvs-mapping.md) requirements it supports, and its `evidence`: the suite, file and exact test title of every test that fails if the rule breaks. For example, `SEC-001` (every table has RLS enabled and forced) points at two pgTAP assertions in `examples/supabase/supabase/tests/security.test.sql`.

`check-invariants.mjs` fails the build when:
- an evidence file does not exist, or sits outside its suite's folder;
- a test title is not in that file, character for character (as an `it(...)` or `test(...)` name in TypeScript and JavaScript, or as a quoted pgTAP description in SQL);
- the only matching test is marked `.skip` or `.todo`;
- an ASVS id is not in the requirement table of [`asvs-mapping.md`](asvs-mapping.md);
- ids are duplicated or reuse a retired id, or a field is missing.

So renaming or deleting a test that an invariant depends on fails CI, with a message that names the invariant.

### Adding an invariant

1. Write the test first and make sure it fails when the control is removed. A test that cannot fail is not evidence.
2. Add an entry to `security/invariants.json` with the next free id (`SEC-030`, ...). Copy the test title exactly from the `it(...)` string or pgTAP description.
3. Use only ASVS ids that already appear in [`asvs-mapping.md`](asvs-mapping.md). If the requirement is not there yet, add the row to the mapping first, in the same pull request.
4. Run `node scripts/check-invariants.mjs` and the suite that holds the test.

### Removing or weakening one

Don't do it to make a build pass ([AGENTS.md](../AGENTS.md)). If an invariant really no longer applies (the feature was removed, or it was merged into another), move its id to a top-level `retired` list with a reason, so the id is never reused:

```json
"retired": [
  { "id": "SEC-011", "reason": "security-guard: allow invariant-removed -- webhooks removed with the newsletter feature" }
]
```

The diff guard flags any removed invariant or evidence entry, and the `security-guard: allow` text in the reason is what lets that one removal through (see [Exceptions](#exceptions)).

## 2. The diff guard: dangerous patterns in what you add

**What goes wrong.** Most security regressions are one line: a `disable row level security` in a migration, a `grant select ... to anon`, a `NEXT_PUBLIC_` prefix on a secret, a `.only(` left in a test file so the other tests in it stop running.

**The fix.** `security-diff-guard.mjs` takes the diff between your branch and its merge base with the target branch (default `origin/main`) and scans only the lines the change adds. Existing code is not re-litigated on every pull request. A few rules also look at removed lines. `node scripts/security-diff-guard.mjs --list-rules` prints them:

| Rule | Flags | Files |
| --- | --- | --- |
| `rls-disabled` | `disable row level security`, `no force row level security` | SQL, code |
| `grant-to-anon` | A `GRANT` whose grantee list includes `anon` or `PUBLIC`, also across several lines | SQL |
| `public-bucket` | `storage.buckets` set to public in SQL, `createBucket(..., { public: true })`, `public = true` in TOML | SQL, code, TOML |
| `csp-unsafe-script` | `'unsafe-inline'` or `'unsafe-eval'` inside `script-src` only. `style-src 'unsafe-inline'`, which the Vercel example uses, does not trigger it | Config and code, not tests |
| `next-public-secret` | `NEXT_PUBLIC_` names containing SECRET, SERVICE_ROLE, PRIVATE, PASSWORD, TOKEN, API_KEY or ACCESS_KEY (publishable names such as `NEXT_PUBLIC_SUPABASE_ANON_KEY` pass) | Config and code |
| `dangerous-html` | `dangerouslySetInnerHTML`, assignments to `innerHTML` or `outerHTML` | Code |
| `dynamic-code` | `eval(` and `new Function(` | Code |
| `no-verify` | `--no-verify` (skipping git hooks) | Config and code |
| `test-skip-only` | `.skip(`, `.only(`, `xit(`, `fit(` and similar | Test files |
| `cors-wildcard-credentials` | `Access-Control-Allow-Origin: *`, a CORS `origin: true`, an `origin` callback that always answers `true`, or `Access-Control-Allow-Origin` set straight from the request's `Origin` header, added in the same file as allowing credentials | Config and code |
| `rls-open-policy` | A `create policy` or `alter policy` with `using (true)` or `with check (true)` (or `1 = 1`) for `anon`, `authenticated`, `public`, or with no `to` clause (which means public). Policies for `service_role` pass | SQL |
| `security-definer-search-path` | A `create function` or `alter function` with `security definer` and no `set search_path` outside the function body. Dollar-quoted bodies are skipped, so text inside them neither triggers nor satisfies the rule | SQL |
| `definer-granted-to-clients` | `grant execute` (or `grant all`) on a function, or on all functions in a schema, to `authenticated`, `anon` or `public`, when the same change creates that function, or any function, as `security definer`. A definer function runs with its owner's rights, so granting it to clients makes it an API that skips RLS (the generic rate-limit helper bug). Grants to `service_role` pass | SQL |
| `table-without-rls` | `create table` in the `public` schema (written `public.x`, or unqualified in a `supabase/` migration) with no `alter table ... enable row level security` for it anywhere in the same change. Other schemas, temporary tables and D1 (SQLite) migrations pass | SQL |
| `service-role-in-client` | `SUPABASE_SERVICE_ROLE_KEY`, `serviceRoleKey`, `service_role_key` or an `sb_secret_` key in `app/**/page.*`, `components/`, `hooks/`, or a file whose added lines include `"use client"` | Code, not tests |
| `insecure-random` | `Math.random()` on a line where it, or the two added lines around it, names a token, secret, password, nonce, salt, session, CSRF value, code, key or id. `Math.random()` for jitter or animation passes | Code, not tests |
| `jwt-verify-weak` | `jwt.verify(...)` without an `algorithms` option, `algorithms: ["none"]`, or `ignoreExpiration: true` | Code, not tests |
| `tls-verify-disabled` | `rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, `strictSSL: false`, `strict-ssl=false` in `.npmrc`, `InsecureSkipVerify: true`, `verify=False`, `curl -k` or `--insecure` | Config and code, not tests |
| `verify-removed` | More calls to `verify...()`, `timingSafeEqual()`, `checkCsrf()`, `isAuthorizedCron()` or `constructEvent()` removed than added across the whole diff. Moving a call to another file is fine | Code, SQL |
| `invariant-removed`, `evidence-removed` | An invariant id or an evidence test removed from `security/invariants.json` and not added back | That file |

Markdown and other prose files are not scanned, so documentation can name these patterns. Diff fixtures (`.diff`, `.patch`) are not scanned either.

**Regex, not a parser.** The guard has no dependencies, so it reads text, not syntax trees (the TypeScript compiler is only installed inside the examples, not at the repo root where the guard runs). The SQL rules split statements with a small scanner that understands quotes, comments and dollar-quoted function bodies; the code rules match lines and, for `jwt.verify` and `insecure-random`, a few neighbouring lines. **A semantic layer** ([`scripts/security-semantic.mjs`](../scripts/security-semantic.mjs)) then reads each changed code file whole and follows values through variables, for three cases the line rules miss: a `Math.random()` result stored under an innocent name and later used as a token, secret, code or id (`insecure-random-flow`); a client file (page, component, hook, or a file that starts with `"use client"`, even when that line is old) importing a local helper that reads the service-role key, up to three imports deep (`service-role-via-import`); and the request `Origin` header stored in a variable and sent back as `Access-Control-Allow-Origin` with no `includes`, `has`, `test` or `===` check on that variable (`cors-origin-reflected`). It parses with the TypeScript compiler when one is installed under `examples/worker` or `examples/vercel` (the CI job runs `npm ci --ignore-scripts` there first; no root dependency) and otherwise falls back to regexes that follow one variable, and the log says which mode ran. It only reports when the source or sink line is added by the diff, it runs on git diffs (not `--diff-file`, unless you pass `--semantic`), and `--no-semantic` turns it off. It is still shallow: no data flow across functions or files (except imports for the service-role rule), no aliasing through objects, and a check anywhere in the file counts as a check. Remaining blind spots: those deeper flows, and `search_path` fixed in a separate `alter function` statement (flagged; add an allow comment or set it inline). Each rule has failing and passing fixtures in `scripts/test/fixtures/guard/`.

### Exceptions

Sometimes a flagged line is intended: a test that feeds a secret-looking name to the code that rejects it, or a public read-only lookup table granted to `anon`. Put a comment on the flagged line, or on the added line directly above it:

```sql
-- security-guard: allow grant-to-anon -- public list of country codes, no personal data, RLS still on
grant select on public.country_codes to anon;
```

The format is `security-guard: allow <rule-id> -- <reason>`. The rule id must match and the reason must not be empty; otherwise the exception does not count and the guard says why. For rules about removed lines there is no line to comment on, so the comment can be on any added line of the diff (in JSON, inside a string value, as in the `retired` example above). Every accepted exception is printed in the job log with its reason, so reviewers see it. Treat a new exception like any other security-relevant code: it needs a reviewer who understands why it is safe.

The gate scripts use the same mechanism on themselves where a rule's own description would trigger it.

## 3. Evidence: what actually ran

**What goes wrong.** "All tests pass" says nothing about which security rules were checked. A suite that did not run, a skipped test, or a job that silently produced no output all look the same as a pass in a summary.

**The fix.** The `evidence` job runs the Worker and Vercel suites with Vitest's JSON reporter and the privacy-audit suite with Node's TAP reporter, then `security-evidence.mjs` matches every evidence test against those results:
- an evidence test is `passed`, `failed`, `skipped` or `not-run`;
- an invariant is **pass** only if every one of its evidence tests ran and passed in this run, **fail** if any failed, and **unknown** otherwise. Nothing that did not run is ever reported as a pass;
- the job fails if any invariant fails, or if a suite it is required to run (`--require worker,vercel,privacy-audit`) produced no results or did not run one of its evidence tests.

The output is `security-evidence.json` (machine-readable) and `security-evidence.md` (also shown in the job summary), with the commit SHA, the date, the suites that ran, per-invariant status and a **limits** section. Download it from the run's artifacts.

The pgTAP suite gates every pull request in the `supabase` job of [`test.yml`](../.github/workflows/test.yml) (`supabase test db`). That command prints one summary line per file, not one line per assertion, so the evidence report could not see individual pgTAP tests. The `pgtap` job in [`security-gates.yml`](../.github/workflows/security-gates.yml) therefore starts the same local database (`supabase db start`) and runs each test file with `psql -X -q -t -A -f`, which prints the pgTAP output itself: `1..30`, then `ok 1 - <description>` or `not ok 2 - <description>` per assertion. It uploads that file as the `pgtap-tap` artifact, and the evidence job downloads it and passes `--tap supabase=<file>`, so the database invariants (`SEC-001` to `SEC-009`, and parts of `SEC-022` and `SEC-023`) show **pass** or **fail** like the others. If the `pgtap` job fails before uploading, the download step is allowed to fail and those invariants stay **unknown**, never pass; the suite still gates the pull request through `test.yml`.

## 4. Mutation testing: do the security tests notice a removed check?

**What goes wrong.** A test can pass for the wrong reason. The session test that checks "too old" sessions expire uses a time past both the idle and the absolute limit, so deleting the absolute limit changes nothing it can see. A token test checks length and uniqueness, which `Math.random()` also satisfies. Coverage numbers do not show this: the line ran, it just was not checked.

**The fix.** [`scripts/mutate-security.mjs`](../scripts/mutate-security.mjs) applies a curated list of security mutants from [`scripts/security-mutants.json`](../scripts/security-mutants.json), one at a time, and runs the whole Worker suite for each. Every mutant must be **killed** (some test fails). A mutant that **survives** is a control nobody would notice disappearing, and the job fails. Each entry names the file, an exact search string, the replacement and why it matters, for example:

```json
{
  "id": "api-key-revoke-cross-tenant",
  "file": "src/api-keys.ts",
  "search": "WHERE id = ?1 AND tenant_id = ?2 AND revoked_at IS NULL\").bind(keyId, tenantId, now)",
  "replace": "WHERE id = ?1 AND (tenant_id = ?2 OR 1) AND revoked_at IS NULL\").bind(keyId, tenantId, now)",
  "why": "One tenant's admin could revoke another tenant's keys (broken tenant isolation)."
}
```

The mutants cover CSRF (each layer), constant-time comparison, the token generator (including a `Math.random()` swap), session hashing, cookie flags and both timeouts, webhook signature and replay window, the admin routes' session and CSRF checks, single-use and expiring links, rate limits and the cost cap, API key secret, revocation, expiry, scope and tenant filters, invite role checks, email binding, single use and expiry, upload size, type, storage key and download headers, log redaction patterns, alert transport, security headers, Turnstile and redirect handling. `node scripts/mutate-security.mjs --list` prints them.

Safety and honesty rules built into the harness:
- **The source tree is never written.** The project is copied to a temporary folder (with `node_modules` linked), mutants are applied to the copy, and the copy is deleted on success, on error and on `SIGINT` or `SIGTERM`. A crash cannot leave a mutated file behind.
- **A mutant cannot rot.** If its search string is missing or appears more than once, the run stops with exit code 2 before anything runs. `--check` does only this, and runs on every push in `security-gates.yml`. When a refactor moves the code, update the search string; delete a mutant only when the control itself was removed.
- **The baseline must pass first.** A suite that already fails would "kill" every mutant.
- **A timeout counts as detected** but is reported separately.

**Three lists, one harness.** The Vercel list runs the example's Vitest suite. The Supabase list mutates the SQL migrations, and its suite is [`test-fresh-db.mjs`](../examples/supabase/scripts/test-fresh-db.mjs): every migration and the pgTAP tests in a brand-new local database, about a second per mutant. pg_cron is stubbed there, so the real extension is only exercised by the `supabase` and `pgtap` jobs.

```bash
node scripts/mutate-security.mjs --mutants scripts/security-mutants.vercel.json
PGTAP_ADMIN_URL=postgresql://user:pass@localhost:5432/postgres \
  node scripts/mutate-security.mjs --mutants scripts/security-mutants.supabase.json
```

**Why not Stryker.** [Stryker's Vitest runner](https://stryker-mutator.io/docs/stryker-js/vitest-runner/) supports only Vitest's own pools (threads, forks and their vm variants) and not browser mode, while the Worker suite runs inside the Workers runtime through `@cloudflare/vitest-pool-workers`, whose docs say it replaces Vitest's Node worker with workerd. A hand-curated list is also closer to the question that matters here: not "is every line checked" but "is every security control checked". Check the current Stryker docs if you want generic mutation testing on Node code.

**What it found.** The first run of 67 mutants killed 60. The 7 survivors were real gaps, each now closed by a new test: the absolute session timeout, `Math.random()` tokens, the length check in `timingSafeEqual` (strings that differ only by trailing NUL characters compared equal without it), the tenant filter on the API key list, the accept-time check that an inviter still holds the invited role, the PEM private key redaction, and the HSTS max-age value. The Worker list now has 94 mutants. Lists for the Supabase migrations and the Vercel example (33 each) were added later, and their first run found 16 more unprotected controls: among them a cron check that accepted any secret of the right length, `X-Frame-Options` tested by name but not value, five CSP directives nobody asserted, a middleware session gate no test exercised, and a memberships policy that could be opened to everyone. All 160 mutants are killed now.

**Adding a control?** Add a mutant that removes it, run `node scripts/mutate-security.mjs --only <id>`, and make sure it is killed.

## 5. Data inventory

[`security/data-inventory.json`](../security/data-inventory.json) lists every personal-data field the examples store (from their migrations and source), with purpose, retention, suggested lawful basis and where it is stored, plus every third-party host the code contacts and from where (browser or server). Where the example code enforces no retention, the inventory says so instead of pretending.

The [privacy audit](../examples/privacy-audit) can enforce the host list:

```bash
node audit.mjs https://your-site.com --inventory ../../security/data-inventory.json
```

It exits 1 if the page contacted a third-party host that the inventory does not list for the browser. An entry is either an exact host or `*.example.com` (any subdomain, not the domain itself). Run it before each release; a new host means updating the inventory and the privacy policy ([chapter 17](17-privacy-policy-and-terms.md)), or removing the host.

## 6. Who may change the gates: CODEOWNERS and the agent hooks

The gates are only as strong as the rule that stops someone (or an agent) from editing them. Two layers do that here:

- **[`.github/CODEOWNERS`](../.github/CODEOWNERS)** names an owner for `security/`, `scripts/`, `tools/`, `.github/`, `.claude/`, `tests/adversarial/`, the example test folders and the migrations. It **only enforces anything when branch protection or a ruleset on `main` has "Require review from Code Owners" turned on.** GitHub does not let an author approve their own pull request, so a solo maintainer cannot satisfy that rule on their own changes; in this repo the file is the template you copy. In a team, turn the setting on, keep at least two owners for these paths, and the agent that opened a pull request can never be its approver.
- **The opt-in Claude Code hooks** in [`.claude/hooks/`](../.claude/hooks) (wired in [`.claude/settings.example.json`](../.claude/settings.example.json)) stop an agent before the change exists: `protect-gates.mjs` blocks `Edit` and `Write` on gate files, resolving `..`, symlinks and letter case (macOS and Windows file systems are case-insensitive); `guard-bash.mjs` blocks shell writes to the same paths; `run-security-gates.mjs` runs the diff guard with `--worktree` (staged, unstaged and new untracked files) before `git commit` and when the agent stops. Hooks run on the developer's machine and can be turned off there, so they complement review and CI, never replace them. The [adversarial suite](../tests/adversarial/README.md) shows which moves they stop and which they do not.

What we knowingly leave open, and why, is in the [accepted risks register](accepted-risks.md).

## What the gates do NOT prove

- **Mutation testing covers the mutants someone wrote.** All of them being killed means those changes are caught, not that every possible weakening is.
- **They check known patterns, not intent.** The diff guard reads lines. A regression written in a form it does not recognise (building the SQL string at runtime, a renamed verification function, a new framework's way of turning off CSRF) passes. Review still matters.
- **An exception is a human decision.** The guard checks that a reason exists, not that the reason is true.
- **A passing invariant means its tests passed on the example code.** It says nothing about your deployed app, your platform settings (Supabase dashboard, Vercel and Cloudflare configuration, DNS, secret storage) or data already in production.
- **Tests only cover the cases someone thought of.** An invariant can be broken in a way none of its evidence tests exercises.
- **The guard only sees what git can see.** With `--worktree` it includes uncommitted edits and new untracked files, but not files your `.gitignore` excludes.
- **The privacy audit sees one page load.** Hosts contacted after login, on other pages or only for some visitors are not seen unless you audit those pages too.
- **None of this is an audit or a penetration test.** It keeps the controls this playbook already has from silently disappearing.

## Common mistakes

- Editing `security/invariants.json` or adding an exception to get a red build green, instead of fixing the cause.
- Writing an exception reason that only restates the rule ("needed", "intended"). Say why it is safe.
- Adding an invariant whose test cannot fail. Break the control once on purpose and watch the test go red.
- Treating `unknown` as `pass` in a release decision. Unknown means not verified.
- Turning the diff guard off for "just this pull request" by changing the workflow. A changed workflow file is itself a security change and needs review.

## Checklist

- [ ] `node scripts/check-invariants.mjs` passes, and every invariant names at least one test that can fail
- [ ] The diff guard runs on every pull request against the target branch, with a read-only token
- [ ] Every `security-guard: allow` comment has a reason a reviewer agreed with
- [ ] The evidence artifact for the release commit shows no `fail`, and every `unknown` is explained
- [ ] `security/data-inventory.json` matches the migrations and the hosts the app really contacts; the privacy audit passes with `--inventory`
- [ ] New security controls come with a test and an invariant in the same pull request
- [ ] Every security mutant is killed, and new controls come with a mutant that removes them

## Further reading

OWASP ASVS 5.0 (the [mapping](asvs-mapping.md) in this repo) · OWASP Secure Code Review Guide · GitHub docs on required status checks and branch protection · Vitest docs on reporters · Node.js docs on the test runner and its reporters · pgTAP documentation · [AGENTS.md](../AGENTS.md) for the rules coding agents follow in this repo, and the `security-diff-review` and `pre-release-gate` skills in [`.claude/skills/`](../.claude/skills).

---

[← AI agents and MCP](23-ai-agents-and-mcp.md) · [Contents](../README.md#contents) · [Threat model →](threat-model.md) · [Platform and runtime checks →](25-platform-and-runtime-checks.md)

> Files under any `test/fixtures/` folder are reported as allowed, not as violations: they are deliberately insecure samples used to test the audit tool and the gates, and are never deployed. Review changes to them like any other code.
