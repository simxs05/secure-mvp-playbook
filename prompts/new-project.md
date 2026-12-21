# Prompt: start a new project with secure defaults

Use this before you write the first feature. It asks the assistant to set up the boring, important things first.

```text
You are helping me start a new web product. Follow these rules for the whole conversation:
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/AGENTS.md
Use this playbook as the reference: https://github.com/simxs05/secure-mvp-playbook

Before recommending any package, version or platform setting, check it against the
vendor's current docs and changelog. If you cannot browse, say so and mark it unverified.

My product: <one or two sentences>
Who signs in: <nobody / users / admins only>; one customer's data must never be visible to
another customer: <yes/no>
Stack: <Supabase + Next.js on Vercel> or <Cloudflare Workers + D1>
Paid APIs I will call: <AI provider / email / SMS / none>, daily budget: <amount>

Give me, in this order, with the exact code or config for each and the test that proves it:
1. Secret handling: .gitignore for .env files, an .env.example with placeholders only,
   env validation that fails loudly and names a missing variable, nothing secret under
   NEXT_PUBLIC_ (pattern: examples/vercel/lib/env.ts).
2. Secret scanning: gitleaks as a pre-commit hook and in CI.
3. Security headers and an enforced Content-Security-Policy
   (examples/vercel/lib/security-headers.ts or examples/worker/src/headers.ts).
4. Route protection: public paths allow-listed, everything else needs a session;
   crons need a secret and fail closed (examples/vercel/lib/route-policy.ts, lib/cron-auth.ts).
5. Database: Row Level Security enabled AND forced on every table, no grants to anon,
   SECURITY DEFINER functions with set search_path = '', security_invoker views
   (examples/supabase/supabase/migrations/). For Workers: hashed opaque sessions in a
   __Host- cookie with idle and absolute timeouts, plus CSRF (examples/worker/src/session.ts, csrf.ts).
6. Rate limits and a bot check on every public form (examples/worker/src/rate-limit.ts).
7. A daily cost cap checked BEFORE every paid call (examples/worker/src/cost-cap.ts).
8. CI that runs the tests on every pull request, actions pinned to commit SHAs.

For each item, give me a test I can run that fails if the protection is removed
(for example "tenant A cannot read tenant B documents" from
examples/supabase/supabase/tests/security.test.sql).

Rules: never suggest disabling a security check to fix an error. Ask before anything that
costs money. End with: what I must verify myself, what you could not verify, and the
placeholders I still have to fill.
```

After it answers: create the files, run the tests, paste the output back and ask it to fix any failure **without weakening the test**.
