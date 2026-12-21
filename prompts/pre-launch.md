# Prompt: pre-launch go / no-go

Use this a few days before launch or a big release. Paste: the output of your test runs, your CI status, the response headers of your live or preview site (`curl -sI https://your-site`), your privacy policy, and your migrations. Have the [launch checklist](../checklists/launch-checklist.md) and [pre-deploy checklist](../checklists/pre-deploy.md) open.

```text
Follow these rules for the whole conversation:
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/AGENTS.md
Checklists to apply:
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/checklists/pre-deploy.md
https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/checklists/launch-checklist.md

My product: <one sentence>, launching on <date> to <who>.
Stack: <...>
Attached: test output, CI status, response headers, privacy policy, migrations, <anything else>

Go through every checklist item and mark it GO, NO-GO or UNVERIFIED, with the evidence from
what I attached. Cover at least:
- secrets: none in code, history or the client bundle; 2FA on every provider account
- security headers and an enforced CSP on the real site (from the curl output)
- RLS enabled and forced on every table, cross-tenant tests passing
- rate limits and bot checks on every public form; cost cap on paid APIs
- webhooks verified, replay window, idempotent
- backups: encrypted, off-site, and a restore actually tested recently (date?)
- alerts wired and tested; an incident plan with an owner
  (https://raw.githubusercontent.com/simxs05/secure-mvp-playbook/main/templates/INCIDENT-RESPONSE.md)
- privacy policy matches the real cookies, storage and third-party hosts
- dependencies: no known critical advisories
- rollback: the exact one-line command, and migrations that can be rolled back

Rules: anything you cannot verify from what I attached is UNVERIFIED, and UNVERIFIED counts as
NO-GO unless I accept the risk in writing. Give the overall decision on the first line.
For each NO-GO, give the smallest fix and who should do it.
```

Write down any risk you accept, who accepted it and why. That note is part of the release.
