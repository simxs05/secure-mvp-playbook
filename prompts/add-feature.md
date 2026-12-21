# Prompt: add a feature safely

Use this for any feature that adds a page, an API route, a table, a form, an upload, a payment, an invite, an export, or an AI call. Paste the relevant existing files (schema, the route next to the new one, an existing test) along with it, with secrets removed.

```text
Follow these rules for the whole conversation:
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/AGENTS.md (section 5 is the method)

I want to add this feature: <describe it: who uses it, on whose data, what it does>
Stack: <Supabase + Next.js on Vercel / Cloudflare Workers + D1 / other>
Attached: <schema or migrations>, <a similar existing route>, <an existing test file>

Work in these steps and stop after each one so I can read it:

STEP 1. Security pre-analysis: assets touched, trust boundaries crossed, who can call it and
how the server checks it, how every query is scoped to one tenant, personal data in and out
(new fields, logs, exports, third parties), new hosts or packages, abuse and cost cases.

STEP 2. Attack-scenario table with columns: attack | what to verify | test name | control.
Always include: not signed in, wrong role, a user of tenant A using an ID from tenant B
(read AND write), oversized or malformed input, repeated calls / rate limit, enumeration,
replay of a token or link, data in the response or logs that should not be there.
If one exists, use the matching file from
https://github.com/simxs05/secure-mvp-playbook/tree/main/docs/feature-threats

STEP 3. Write every row as a test, in the style of my attached test file, BEFORE the
feature code. Tell me how to run them and what failure I should see.

STEP 4. Only after I paste the failing output: write the feature so the tests pass.

STEP 5. Review your own code as a strict reviewer: removed or weakened checks, new grants,
secrets, new third-party hosts, model output or user input used without validation.
List findings as blocking / non-blocking.

STEP 6. End with this report:
## Security report
- What changed:
- Controls touched:
- Tests and how to run them:
- Remaining risks:
- Assumptions I must confirm:
- Not verified:

Never tell me to disable RLS, CSRF, signature checks, CSP or rate limits to make it work.
Never change a test so it passes. Never claim the code is secure because it works.
```

Run the tests at step 3 and step 4 yourself and paste the real output. Do not skip step 3: a test written after the code tends to test what the code does, not what it should do.
