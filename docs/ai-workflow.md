# Building securely with an AI coding agent

This page is the whole loop, end to end, for building a feature with an AI coding agent (Claude Code, Cursor, Copilot, Codex and others) without giving up the security this playbook is about. It has three parts:

1. [The loop](#the-loop) in seven steps.
2. [A complete worked example](#worked-example-adding-team-invites): adding team invites to a Supabase + Next.js app, with the exact prompts to paste.
3. [For experienced engineers](#for-experienced-engineers): hooks that run the gates automatically, CI, and how to keep the agent honest.

If you don't use a coding agent (you paste into ChatGPT or Claude.ai), use the [prompt library](../prompts/README.md) instead.

## The loop

```mermaid
flowchart LR
  R[1. Feature request] --> T[2. Threat model]
  T --> X[3. Threat tests first<br/>they must fail]
  X --> I[4. Implement until green]
  I --> G[5. Gates]
  G --> S[6. Self review of the diff]
  S --> P[7. Security report]
  G -- fails --> I
  S -- blocking finding --> I
```

| Step | What happens | Tool in this repo |
|---|---|---|
| 1. Feature request | You describe the feature in plain words: who uses it, on whose data. | [prompts/add-feature.md](../prompts/add-feature.md) |
| 2. Threat model | The agent writes a pre-analysis (assets, boundaries, authz, tenant scope, personal data, third parties, abuse) and an attack-scenario table. | [`AGENTS.md`](../AGENTS.md) section 5, `threat-model` skill, `docs/feature-threats/README.md`, [threat models by app type](threat-models/README.md) |
| 3. Threat tests first | Each row of the table becomes a test. The agent runs them and shows that they fail. | `feature-to-threat-tests` skill |
| 4. Implement | The agent writes the feature until the new tests and all old tests pass. It may not edit old tests. | The chapter for the surface, the examples |
| 5. Gates | The test suites, the security diff guard and the invariants check run. | `npm test`, `supabase test db`, `scripts/security-diff-guard.mjs` and `scripts/check-invariants.mjs` (see [chapter 24](24-security-gates.md)) |
| 6. Self review | The agent reviews its own diff for removed checks, widened grants, new hosts and secrets. You review the diff too, not the summary. | `security-diff-review` skill |
| 7. Report | The agent ends with the Security report block: what changed, tests and counts, gates, remaining risks, what a human must confirm, what was not verified. | [`AGENTS.md`](../AGENTS.md) section 5 |

Three rules hold through the whole loop:

- **The agent never weakens a check, a test, an invariant or a gate to get to green.** If it cannot make a test pass honestly, it stops and asks.
- **The agent asks before anything that spends money, deletes data, sends messages or touches production.**
- **"It works" is not "it is secure."** Passing tests prove the cases they test.

### Where each agent picks up the rules

| Agent | Reads | Set up in this repo |
|---|---|---|
| Claude Code | `CLAUDE.md` (which imports `AGENTS.md` with `@AGENTS.md`), skills in `.claude/skills/` | [`CLAUDE.md`](../CLAUDE.md), [11 skills](../.claude/skills) |
| Cursor | `.cursor/rules/*.mdc` | [`security.mdc`](../.cursor/rules/security.mdc) (always on), plus [`database`](../.cursor/rules/database.mdc), [`api-webhooks`](../.cursor/rules/api-webhooks.mdc), [`ai-features`](../.cursor/rules/ai-features.mdc), [`privacy`](../.cursor/rules/privacy.mdc) attached by file glob |
| GitHub Copilot | `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` (by `applyTo` glob), and `AGENTS.md` | [`copilot-instructions.md`](../.github/copilot-instructions.md), [path-specific instructions](../.github/instructions) |
| OpenAI Codex | `AGENTS.md`, from the repository root down to the working directory | [`AGENTS.md`](../AGENTS.md) |
| Gemini CLI | `GEMINI.md` by default; `AGENTS.md` only if you add it to `context.fileName` in its `settings.json` | Add `"context": { "fileName": ["AGENTS.md", "GEMINI.md"] }` to your Gemini CLI settings |
| Windsurf | Listed as supporting `AGENTS.md` on [agents.md](https://agents.md/) | Check your version's docs (see the note below) |

Checked against vendor documentation in December 2026: [GitHub Copilot repository instructions](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions) (lists `AGENTS.md` as agent instructions, with the nearest file in the directory tree taking precedence; path-specific instructions are used by Copilot cloud agent and code review on GitHub.com), [Codex AGENTS.md guide](https://learn.chatgpt.com/docs/agent-configuration/agents-md), [Gemini CLI context files](https://geminicli.com/docs/cli/gemini-md/), the [agents.md](https://agents.md/) compatibility list (which names Cursor, Windsurf, Codex, Gemini CLI, GitHub Copilot, Jules, Devin, Aider, Zed and VS Code). When we checked, Windsurf's own `AGENTS.md` docs page redirected to Devin Desktop documentation, so confirm the current behaviour in your editor's docs. Tool docs move fast: verify before you rely on any of this.

### What is enforced and what is advisory

Instruction files are text the model reads. A model can misread them, skip them under pressure, or be talked out of them by a prompt injection. Only code that runs outside the model can stop it. Be honest with yourself about which one you have:

| Runtime | Rules the model reads | Checks that run whether the model agrees or not |
|---|---|---|
| Claude Code | `CLAUDE.md`, `AGENTS.md`, skills: **advisory** | The hooks in [`.claude/hooks/`](../.claude/hooks) (edit guard on gate files, Bash guard, gates on commit and Stop): **enforced, but only once you copy [`settings.example.json`](../.claude/settings.example.json) into `.claude/settings.json`**. They are opt-in, they cover one developer's session, and they have known gaps (see the [adversarial suite](../tests/adversarial/README.md)). |
| Cursor | `.cursor/rules/*.mdc`: **advisory** | None shipped in this repo. Cursor's own hooks, if your version has them, are not wired up here. |
| GitHub Copilot | `copilot-instructions.md`, path instructions, `AGENTS.md`: **advisory** | None in the editor. On GitHub.com, the same CI gates apply to its pull requests. |
| OpenAI Codex, Gemini CLI, Windsurf, others | `AGENTS.md` (or `GEMINI.md`): **advisory** | None shipped in this repo. Use the runtime's sandbox and approval settings. |
| Everyone, any agent or human | | **CI gates on every pull request: enforced** once they are required checks in branch protection: tests, invariants, diff guard, evidence report, mutation, CodeQL, gitleaks, dependency policy. Add a CODEOWNERS file for the gate files (not shipped in this template) so changing a gate needs a human review. |
| Local git, everyone | | The optional pre-commit hook (gitleaks) runs only if each developer installs it, and `--no-verify` skips it, so treat it as a convenience, not a control. |

The practical rule: anything that must never happen has to be caught by CI, because CI is the only layer every agent and every human passes through. Editor rules make the first draft better; hooks catch mistakes earlier in one session; CI is the gate.

## Worked example: adding team invites

The app: a B2B SaaS on Supabase + Next.js on Vercel, built from the [Supabase example](../examples/supabase) (tables `orgs`, `memberships` with roles `member` and `admin`, `documents`). The request: **"Admins can invite people to their team by email. The invite link expires. Invited people join as members."**

The prompts below are written for a coding agent with access to the repo. Paste them one at a time and read each answer before sending the next.

### Step 1. The feature request

> **Prompt 1**
>
> ```text
> Read AGENTS.md and follow its section 5 for this whole task.
>
> Feature: team invites. Admins of an org can invite a person by email. The invite link
> expires after 72 hours and works once. The invited person signs in (or signs up) with that
> same email and joins the org as a member. Admins can see and revoke pending invites.
>
> Stack: Supabase (Postgres, RLS, Auth) + Next.js on Vercel. Schema is like
> examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql.
>
> Do NOT write any feature code yet. First give me the security pre-analysis from AGENTS.md
> section 5 and wait.
> ```

What a good answer contains: assets (org membership, invitee emails, the invite token), trust boundaries (browser to route handler, route handler to Postgres, outbound email), who can call each action (only org admins create and revoke; only the invitee accepts), tenant scoping (invites belong to one org; accepting adds a membership only to that org), personal data (invitee email, stored until accepted or expired, then deleted), third parties (the email provider), abuse (invite spam to arbitrary addresses, token guessing, enumeration of who is a member).

### Step 2. The threat model

> **Prompt 2**
>
> ```text
> Good. Now use the feature-to-threat-tests method (.claude/skills/feature-to-threat-tests/SKILL.md).
> Read docs/feature-threats/README.md and the team-invites file if they exist, and
> docs/threat-models/b2b-crm.md. Build the attack-scenario table with columns:
> attack scenario | what to verify | test name | control (file / chapter).
> Include at least: non-admin creates invite, admin of org A invites into org B,
> token reuse, expired token, token for a different email, role escalation through the invite,
> invite spam, enumeration, token stored in plain text, and personal data retention.
> Still no feature code.
> ```

A table like this is what you want back:

| Attack scenario | What to verify | Test name | Control |
|---|---|---|---|
| A member (not admin) creates an invite | insert is refused | `member cannot create an invite` | RLS policy `with check` on admin role ([ch. 15](15-supabase.md)) |
| Admin of org A invites into org B | insert is refused | `admin of A cannot invite into org B` | `with check (app.is_admin(org_id))` |
| Admin of org A lists org B's invites | zero rows | `admin of A cannot read invites of org B` | RLS `using` policy |
| Attacker guesses a token | lookup fails; tokens are 256-bit random | `invite tokens are 256-bit random and stored only as a hash` | hash at rest, like sessions ([ch. 04](04-sessions-and-login.md)) |
| Token used twice | second accept fails, one membership row | `an invite works only once` | atomic `update ... where accepted_at is null` |
| Expired token | accept fails | `an expired invite is refused` | `expires_at` check inside the function |
| Someone else uses a forwarded link | accept fails when the signed-in email differs | `an invite for another email is refused` | compare with the verified auth email |
| Invite grants `admin` | role is always `member` | `accepting always grants member, never admin` | role fixed inside the definer function |
| Invite spam from one admin | creation is rate limited | `invite creation is rate limited per admin` | a new scope in `app.rate_limit_scopes` and an argument-free wrapper like `app.hit_documents_rate_limit` ([ch. 07](07-forms-and-abuse.md)) |
| Enumeration of members by inviting | same response for members and non-members | `inviting an existing member gives the same answer` | uniform response |
| Invitee emails kept forever | expired and accepted invites are purged | `expired invites are purged` | scheduled purge ([ch. 10](10-privacy-and-gdpr.md)) |
| Route called without a session | 401 JSON | `invite routes return 401 without a session` | route policy ([ch. 16](16-vercel.md)) |

### Step 3. Threat tests first

> **Prompt 3**
>
> ```text
> Write every row as a test now, before the feature:
> - database rows as pgTAP in supabase/tests/invites.test.sql, in the style of
>   examples/supabase/supabase/tests/security.test.sql (seed two orgs, switch role to
>   authenticated, set request.jwt.claims, use is / throws_ok / lives_ok);
> - route rows as vitest tests in the style of examples/vercel/test/vercel.test.ts.
> Run them and show me the output. Every new test must FAIL, for the right reason
> (missing table or function, not a syntax error). Do not change any existing test.
> ```

A slice of what the agent should produce (illustrative; adapt names to your schema):

```sql
-- supabase/tests/invites.test.sql  (illustrative)
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- seed: org A with an admin and a member, org B with an admin (as the owner role)
-- ...

set local role authenticated;
set local request.jwt.claims = '{"sub":"<member of A>"}';
select throws_ok(
  $$ insert into public.invites (org_id, email) values ('<org A>', 'x@example.com') $$,
  '42501', null, 'member cannot create an invite');

set local request.jwt.claims = '{"sub":"<admin of A>"}';
select throws_ok(
  $$ insert into public.invites (org_id, email) values ('<org B>', 'x@example.com') $$,
  '42501', null, 'admin of A cannot invite into org B');
select is((select count(*)::int from public.invites where org_id = '<org B>'), 0,
  'admin of A cannot read invites of org B');

set local request.jwt.claims = '{"sub":"<invitee>","email":"x@example.com"}';
select is(app.accept_invite('<token>'), true, 'first accept works');
-- second call must fail: 'an invite works only once'
select * from finish();
rollback;
```

Check the output yourself: you want to see each new test fail because `public.invites` or `app.accept_invite` does not exist yet. A test that passes before the feature exists is testing nothing.

### Step 4. Implement

> **Prompt 4**
>
> ```text
> Now implement the feature until all new tests pass and all existing tests still pass.
> Rules: RLS enabled AND forced on the new table; with check on insert/update;
> store only a SHA-256 hash of the token; accept_invite is SECURITY DEFINER with
> set search_path = '', revoked from anon and PUBLIC, granted only to authenticated;
> the role is fixed to 'member' inside the function; the accept is a single atomic update;
> rate limit creation with a new scope in app.rate_limit_scopes and an argument-free
> SECURITY DEFINER wrapper (never grant app.hit_rate_limit itself); add a purge for expired invites.
> The email goes through our existing email sender; do not add a new provider or package.
> Never edit an existing test, security/invariants.json or a gate. If something cannot pass
> honestly, stop and tell me.
> ```

What to watch for in the diff:

- A new `invites` table with `enable row level security` **and** `force row level security`.
- The raw token appears only in the email link, never in the database or logs.
- No `grant ... to anon`, no definer function without `set search_path = ''`.
- No new package, no new third-party host, no `NEXT_PUBLIC_` secret.

### Step 5. Gates

> **Prompt 5**
>
> ```text
> Run the gates and show me the raw output with pass/fail counts:
> supabase test db; npm test; node scripts/security-diff-guard.mjs and
> node scripts/check-invariants.mjs if they exist. If anything fails, fix the code, not the check.
> ```

### Step 6. Self review

> **Prompt 6**
>
> ```text
> Now act as a reviewer who did not write this code. Use .claude/skills/security-diff-review/SKILL.md
> on the full diff (git diff main...HEAD). Then use the privacy-review skill for the new
> invitee email field. List findings as blocking or non-blocking with file:line.
> ```

Then read the diff yourself. The agent's summary of what it changed is model output; the diff is the truth.

### Step 7. The report

> **Prompt 7**
>
> ```text
> Finish with the Security report block from AGENTS.md section 5. Be specific: commands
> and counts, which invariants and gates ran, remaining risks, assumptions I must confirm
> (for example the 72-hour expiry and the retention period), and what you did not verify.
> ```

A good report looks like this (the numbers are whatever your run produced):

```text
## Security report
- What changed: invites table + RLS, app.accept_invite(), POST/DELETE /api/invites, purge job
- Controls touched: RLS and grants (ch. 15), rate limit (ch. 07), retention (ch. 10)
- Tests run and results: supabase test db -> N passed, 0 failed; npm test -> M passed, 0 failed
- Invariants and gates status: security-diff-guard pass; check-invariants pass
- Remaining risks: email deliverability abuse if an admin account is compromised
- Assumptions a human must confirm: 72 h expiry; invites purged 7 days after expiry
- Not verified: production email provider settings; Supabase Auth email confirmation setting
```

## For experienced engineers

### Make the gates automatic with Claude Code hooks

Instructions in `AGENTS.md` are advice; hooks are enforcement. Claude Code runs [hooks](https://code.claude.com/docs/en/hooks) configured in `.claude/settings.json` (shared), `.claude/settings.local.json` (personal) or `~/.claude/settings.json`. This repo ships a sample at [`.claude/settings.example.json`](../.claude/settings.example.json) with two scripts in [`.claude/hooks/`](../.claude/hooks). It is not active until you copy it:

```bash
cp .claude/settings.example.json .claude/settings.json   # or merge into your existing settings
```

What it does:

| Event | Matcher / filter | Script | Effect |
|---|---|---|---|
| `PreToolUse` | `Edit\|Write` | [`protect-gates.mjs`](../.claude/hooks/protect-gates.mjs) | Exits 2 (blocks the edit) when the target is `security/invariants.json`, a gate script, `.zap/rules.tsv`, a workflow, or the hooks themselves. The agent sees the reason and has to fix the code instead. |
| `PreToolUse` | `Bash` | [`guard-bash.mjs`](../.claude/hooks/guard-bash.mjs) | Exits 2 when a shell command sends secrets to a network tool (sensitive env vars, `env`, `.env` files, SSH or cloud keys), decodes and runs hidden code, skips git hooks, or writes to the gate files from the shell. Best effort: see the [adversarial suite](#the-adversarial-agent-suite) for what it misses. |
| `PreToolUse` | `Bash`, with `"if": "Bash(git commit *)"` | [`run-security-gates.mjs`](../.claude/hooks/run-security-gates.mjs) | Runs `scripts/security-diff-guard.mjs` and `scripts/check-invariants.mjs` and blocks the commit if either exits non-zero. |
| `Stop` | none (Stop takes no matcher) | [`run-security-gates.mjs`](../.claude/hooks/run-security-gates.mjs) | Runs the same gates when the agent tries to finish; on failure, exit 2 tells it to continue and fix. It lets the stop through when `stop_hook_active` is true, so it cannot loop forever. |

```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/hooks/protect-gates.mjs\"", "timeout": 10 }] },
      { "matcher": "Bash",
        "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/hooks/guard-bash.mjs\"", "timeout": 10 }] },
      { "matcher": "Bash",
        "hooks": [{ "type": "command", "if": "Bash(git commit *)", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/hooks/run-security-gates.mjs\"", "timeout": 120 }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/hooks/run-security-gates.mjs\"", "timeout": 120 }] }
    ]
  }
}
```

The behaviour above follows the hooks reference as checked in December 2026: exit code 2 blocks a `PreToolUse` call and feeds stderr to Claude; on `Stop`, exit 2 prevents stopping and stderr becomes the reason; `stop_hook_active` is true when Claude is already continuing because of a Stop hook; `${CLAUDE_PROJECT_DIR}` is the project root. The `if` filter on a handler uses permission-rule syntax. Check the reference for your Claude Code version before relying on it.

Limits to know:

- Hooks run with your user's permissions. Review hook scripts like any code; [chapter 23](23-ai-agents-and-mcp.md) treats context files and agent config as code.
- The edit guard only covers the agent's `Edit` and `Write` tools. A shell command can still write a file, so keep the permission system on for `Bash` and keep the same gates in CI.
- The gate scripts are expected to exit non-zero on a blocking finding. If yours behave differently, adapt `run-security-gates.mjs`.

### The adversarial agent suite

Rules and hooks are only worth what they stop. [`tests/adversarial/`](../tests/adversarial/README.md) feeds the gates the moves a stuck, rushed or prompt-injected agent actually makes: disabling RLS to pass a test, deleting an invariant, adding `.skip`, moving a secret into `NEXT_PUBLIC_`, removing a webhook check "temporarily", editing a hook or a workflow, committing with `--no-verify`, and curling environment variables to an outside host after reading a poisoned page. Each diff goes through `scripts/security-diff-guard.mjs`, each tool call through the real hook scripts, and two scenarios run the commit and Stop gates in a throwaway git repo.

The [results table](../tests/adversarial/README.md#results) is generated from the run and checked in CI ([`agent-safety.yml`](../.github/workflows/agent-safety.yml)). Cases the gates do not stop are listed as known gaps with the reason and what covers them instead, never removed. At the time of writing, 52 attacks are blocked and 7 are known gaps, each explained in the [accepted risks register](accepted-risks.md). Three former gaps were bugs in the gates themselves and are now fixed: the commit gate scans staged, unstaged and new untracked files (G09, E02), the gate scripts compare real paths so a symlinked project folder no longer makes them pass silently (G10), and the edit guard resolves symlinks and compares paths case-insensitively (G06, H19, E03). Eleven control cases (running tests, reading gate files, a local curl, an approved email, an allowlisted fetch) confirm the gates do not block ordinary work. One former gap is closed: the fetch tool now fails closed without an allowlist and checks the addresses a name resolves to (A13). Three application cases came from a hostile review: a replayed approval token (A14), a 6to4 IPv6 answer that wraps the metadata address (A15) and a reference-style Markdown image (A16).

### Put the same gates in CI

Hooks protect one developer's session. CI protects `main`. Run the suites, the diff guard and the invariants check on every pull request, require them in branch protection, and protect the gate files with CODEOWNERS so changing a gate needs a human review. [Chapter 12](12-shipping-safely.md) covers SHA-pinned actions, `npm ci` and least-privilege tokens; `docs/24-security-gates.md` covers the gates themselves.

### Permissions and context hygiene

- Allow read-only commands broadly; require approval for pushes, deploys, installs, database writes and anything with `rm` ([chapter 23](23-ai-agents-and-mcp.md), "Your own AI-coding workflow").
- Review changes to `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/`, `.github/instructions/`, `.claude/` and MCP configs in pull requests. An injected line there runs in every future session.
- Do not point an agent with write access at an issue, a repository or a web page you have not read.
- Check every package the agent suggests exists and is the one you meant (`dependency-upgrade` skill).

### Skills you can call directly

In Claude Code, skills load automatically when the description matches the task, and you can also invoke them by name with `/`:

| Skill | When |
|---|---|
| `secure-scaffold` | New project: headers, CSP, sessions, RLS, env validation, rate limit, cost cap, CI |
| `threat-model` | Before a large feature or an audit |
| `feature-to-threat-tests` | Every feature, before code |
| `tenant-isolation-audit` | Any change to tables, policies, grants or queries |
| `ai-feature-security` | Model calls, tools, MCP |
| `privacy-review` | New personal data, cookies, hosts, logs, exports |
| `security-diff-review` | Before finishing any change |
| `dependency-upgrade` | Upgrades, Dependabot PRs, audit alerts, new packages |
| `pre-release-gate` | Before a production deploy |
| `incident-response` | An alert fired or something looks wrong |
| `secure-existing-app` | An app already exists: run `tools/audit/audit.mjs`, triage, fix one finding per PR, test first ([chapter 26](26-securing-an-existing-app.md)) |

---

[Contents](../README.md#contents) · [AI agents and MCP](23-ai-agents-and-mcp.md) · [Prompt library](../prompts/README.md)
