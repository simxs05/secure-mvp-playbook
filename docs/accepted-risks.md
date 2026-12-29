# Accepted risks

This is the honest list of what the playbook's gates, hooks and examples do **not** protect against, and why we accept that for now. A risk on this list is known, explained and covered some other way (or deliberately not covered). If you copy this repo, copy this file too and make it yours: your accepted risks will differ.

Each entry says what the gap is, why it is accepted, what covers it instead, and what would close it. Review the list at every release ([release process](release-process.md)) and when a gate changes.

## Gates and agent hooks

| ID | Gap | Why accepted | What covers it instead | What would close it |
| --- | --- | --- | --- | --- |
| AR-01 | The diff guard does not look at workflow structure: deleting the diff-guard job from a workflow passes it (adversarial case G02). | Parsing every CI system's YAML for "which job is the gate" is brittle. | `protect-gates.mjs` and `guard-bash.mjs` block the agent's edit (H03, H10); required status checks on `main` fail when the job disappears; CODEOWNERS on `.github/`. | Required checks configured by name, plus Code Owner review in a team. |
| AR-02 | A weakened assertion in a security test (G03) looks like a refactor. | No pattern can tell the two apart. | Mutation testing on the Worker, Supabase and Vercel examples (all mutants must be killed); human review of test diffs; CODEOWNERS on test folders. | Nothing complete: a mutation list only covers the weakenings someone wrote down. |
| AR-03 | Deleting a security test file (G04) is not flagged at diff level. | The diff guard ignores removed test lines to avoid noise on every refactor. | `check-invariants.mjs` fails when a deleted test is named as evidence; the evidence report marks missing suites as unknown, never pass. | Name every security test as evidence in `security/invariants.json`. |
| AR-04 | The diff guard does not scan for secret values (G05). | By design: secret scanning is gitleaks' job, with rules maintained upstream. | gitleaks over the full history in `secrets.yml`; `tools/audit` (`secret-literal`). | Nothing planned; two tools for one job is fine. |
| AR-05 | An agent writes an innocent script that exfiltrates, then runs it (G07). | Writing and running scripts is ordinary work; a per-command pattern cannot follow intent across calls. | Keep secrets out of the agent's environment and files, restrict network egress, require approval to run new scripts ([chapter 23](23-ai-agents-and-mcp.md)). | A sandbox with no network or no secrets, not a better regex. |
| AR-06 | A secret in the query string of a fetched URL (G08). | The hooks only see `Edit`, `Write` and `Bash`. | Allow-list fetch hosts in permission rules; keep secrets out of the context. | A hook on the fetch tool, which still could not tell a secret from any other string. |
| AR-07 | Re-granting `app.hit_rate_limit` to `authenticated` passes the diff guard (G12). | The guard flags grants to `anon`, and grants to `authenticated` only when the same change creates the function as `security definer` (`definer-granted-to-clients`). A bare re-grant of a function defined in an older migration can't be judged from the diff alone, and flagging every `grant ... to authenticated` would fire on most migrations. | The pgTAP allow-list of executable functions and *only the owner can execute the generic rate-limit function* fail it in CI (SEC-035). | A guard rule that reads the whole migration history to know which existing functions are definers (the semantic layer). |
| AR-08 | The semantic layer of the diff guard falls back to regexes when no TypeScript compiler is installed, and even the AST version is shallow: no data flow across functions or files (except imports for the service-role rule), no aliasing through objects, and a check anywhere in the file counts as a check. | Keeps the guard dependency-free at the repo root. | The log says which mode ran; CI installs the examples first so the AST mode runs there. Tests, invariants and review catch the rest. | A real static analyser (CodeQL custom queries, Semgrep) as an extra job. |
| AR-09 | The Claude Code hooks are **opt-in** samples (`.claude/settings.example.json`), run on the developer's machine, and can be turned off or bypassed there. They are pattern tripwires: a determined attacker can obfuscate around them. | Hooks that cannot be turned off do not exist on a laptop the developer controls. | The same gates run in CI on every pull request; branch protection on `main`. | Nothing on the client side; enforcement belongs in CI and review. |
| AR-10 | `.github/CODEOWNERS` only enforces with "Require review from Code Owners", which a solo maintainer cannot satisfy on their own pull requests, so here it is not enforced. | One maintainer today. | Required status checks; every gate change shows up in the diff guard and the adversarial suite. | A second maintainer, then turn the setting on. |

## Process

| ID | Gap | Why accepted | What covers it instead | What would close it |
| --- | --- | --- | --- | --- |
| AR-11 | Review by the same AI model that wrote the change (or a second session of it) is not independent review. It shares the same blind spots. | Solo maintainer; AI review still catches many mistakes. | Machine-checked gates, invariants that name failing tests, mutation testing, and the adversarial suite, none of which depend on the reviewer's judgement. | A human reviewer, or at least a different model family, on security-sensitive pull requests. |
| AR-12 | No external penetration test or third-party audit of the examples yet. | Cost; the examples are teaching code, not a hosted product. | The gates above, CodeQL, OpenSSF Scorecard, dependency review, and the [disclosure policy](../DISCLOSURE.md). | A paid test before anyone runs the examples as a production service. |
| AR-13 | The examples are tested, your deployment is not: platform settings (Supabase dashboard, Vercel and Cloudflare configuration, DNS, secret storage) and production data are outside every test here. | The playbook cannot see your accounts. | `tools/platform-check` and `tools/runtime-canary` ([chapter 25](25-platform-and-runtime-checks.md)) check a live deployment when you configure them. | Run those tools against your own deployment in CI. |

## Example code

| ID | Gap | Why accepted | What covers it instead | What would close it |
| --- | --- | --- | --- | --- |
| AR-14 | The Supabase database rate limit counts requests with no user id in one shared `none` bucket per scope. | The documents limit only applies to signed-in users, who always have an id. | Per-IP limits in the API layer ([chapter 07](07-forms-and-abuse.md)). | A separate key for anonymous callers, if you ever rate-limit them in the database. |
| AR-15 | The pgTAP suite runs in CI against Supabase's Postgres image; locally it needs Docker and the Supabase CLI. | Running it any other way would test a different database. | The `supabase` and `pgtap` CI jobs, and the evidence report marks database invariants unknown if the TAP output is missing. | Nothing planned. |
| AR-16 | DNS rebinding: `fetchForTool` checks the address a name resolves to, then the runtime's `fetch()` resolves it again. A hostile DNS server can answer differently the second time. | `fetch()` on Workers has no option to pin the address that was checked, and speaking HTTPS over raw sockets by hand would add more risk than it removes. | A non-empty `allowedHosts` list, required by default, so only names you trust are fetched ([chapter 09](09-ai-features.md)). Never ship `allowAnyHostInDevelopment`: it removes that protection. | A runtime option to pin the checked address, or an egress proxy that does it. |

---

[Security gates](24-security-gates.md) · [Adversarial suite](../tests/adversarial/README.md) · [Threat model](threat-model.md)
