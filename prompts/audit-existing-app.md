# Prompt: audit an app you already have

Use this when the app exists and you want a prioritised list of what is wrong. Paste (secrets removed): your migrations or schema, your API routes or server handlers, middleware, your env example, `package.json`, and any config such as `vercel.json` or `wrangler.toml`. For a big app, do it one area at a time (database, then routes, then frontend).

```text
Follow these rules for the whole conversation:
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/AGENTS.md
Use the method in https://github.com/simxs05/secure-mvp-playbook/blob/main/docs/threat-model.md
and the closest app-type profile in
https://github.com/simxs05/secure-mvp-playbook/tree/main/docs/threat-models

My app: <what it does, who uses it, whether customers share one database>
Stack: <Supabase + Next.js on Vercel / Cloudflare Workers + D1 / other>
Attached: <files>

1. Inventory first: list the assets, the entry points (routes, forms, webhooks, crons, AI
   calls), the trust boundaries and the third parties you can see in the files.
2. Check against the playbook's 11 non-negotiables:
   https://github.com/simxs05/secure-mvp-playbook#the-11-non-negotiables
3. Then walk STRIDE over each entry point. Look especially for: tables without RLS enabled
   AND forced, policies without "with check", the tenant taken from the request instead of
   the session, views without security_invoker, SECURITY DEFINER without a pinned
   search_path, grants to anon, secrets in code or under NEXT_PUBLIC_, missing CSRF,
   webhooks not verified on the raw body, public forms without rate limits or bot checks,
   paid API calls without a budget check, personal data in logs, missing security headers or CSP.
4. For every finding give: status (confirmed with file and line / suspected / could not
   check), severity (critical, high, medium, low), the fix, and a test that proves the fix.
5. Order the fixes: what to do today, this week, before launch.
6. End with what you did NOT look at. Do not tell me the app is secure; tell me what you checked.
```

Then fix the critical items one at a time with [add-feature.md](add-feature.md) style steps (test first, then fix).
