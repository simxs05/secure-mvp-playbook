# Prompt: secure an existing (vibe-coded) app, step by step

Use this when you built an app quickly (often with an AI assistant), it works, and you now want to make it safe without rewriting it. It is the chat version of the [`secure-existing-app`](../.claude/skills/secure-existing-app/SKILL.md) skill. Where [audit-existing-app.md](audit-existing-app.md) gives you a list of problems, this prompt walks you through fixing them, one small change at a time, each with a test.

**Best:** run the free audit tool on your own computer first and paste its report. It needs only Node 22 and never sends anything over the network:

```bash
git clone https://github.com/simxs05/secure-mvp-playbook
node secure-mvp-playbook/tools/audit/audit.mjs path/to/your-app > audit.md
```

**Then paste into the chat** (remove every secret value first; if one slipped in, rotate it):

1. `audit.md` (if you ran the tool).
2. Your file tree: `git ls-files` (or `find . -type f -not -path "*/node_modules/*" | head -300`).
3. The key files: `package.json`, `next.config.*` / `wrangler.toml` / `vercel.json`, `middleware.ts`, every file in `supabase/migrations/`, your API routes (`app/api/**/route.ts`, `pages/api/**`), webhook handlers, any file that creates a Supabase client, and `.env.example`.

```text
Follow these rules for the whole conversation:
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/AGENTS.md
The workflow is https://github.com/simxs05/secure-mvp-playbook/blob/main/docs/26-securing-an-existing-app.md

My app: <what it does, who uses it, whether customers share one database>
Stack: <Supabase + Next.js on Vercel / Cloudflare Workers + D1 / Express / other>
In production with real users: <yes/no>
Attached: <audit.md, file tree, key files>

Step 1. Triage. If audit.md is attached, go through every finding: confirm it from the files
(confirmed with file:line / false positive / cannot tell from what I pasted). If it is not
attached, find the same classes of problem yourself: tables without RLS enabled AND forced,
"using (true)" policies, grants to anon, the service-role key or secrets in client code or
under NEXT_PUBLIC_, committed .env files, webhooks without signature checks, SQL built from
strings, API routes that change data without an auth check, auth routes without rate limits,
cookies without HttpOnly/Secure/SameSite, CORS * with credentials, no CSP, model calls without
max_tokens or a budget, uploads without size/type checks, Google Fonts or analytics before consent.

Step 2. Tell me FIRST about any leaked secret, with exactly which key to rotate where.
Rotation comes before any code change.

Step 3. Give me a numbered plan: one small change per step, critical and high first. For each
step name the playbook chapter and the example file to copy from
https://github.com/simxs05/secure-mvp-playbook/tree/main/examples

Step 4. Then do ONLY step 1 of the plan:
  a. the test that proves the problem (it must fail today), with the command to run it;
  b. the fix, adapted from the playbook example, as complete files or a diff;
  c. what I should see when I run the test again.
Stop and wait for me to paste the test output before the next step.

Never weaken a check to make something work. Never tell me the app is secure; at the end,
list what you checked, what you could not check from the files I pasted (platform settings,
git history, dependencies, production data), and what I must decide myself.
```

Chat assistants cannot run your tests. Run every test yourself, paste the real output back, and only move on when the new test passes and the old ones still do. After each step, run the audit again: the finding should be gone and nothing new should appear.
