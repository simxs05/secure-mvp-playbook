---
name: incident-response
description: Use when an alert fired (canary_key, honeypot, audit_chain_broken, error_spike, cost_cap), a secret may have leaked, someone reports a vulnerability or a breach, data looks wrong, or the user says "we got hacked" or "something is off". Drives templates/INCIDENT-RESPONSE.md and the alert runbook in docs/operations.md. Proposes actions; a human approves every containment step.
---

# incident-response

Follow [AGENTS.md](../../../AGENTS.md) section 5. Speed matters, but **you do not rotate keys, delete data, lock accounts, roll back or notify anyone yourself**: you prepare each action and a human approves and runs it. Never paste a secret into chat or a log.

## Inputs

- What was seen: the alert message, log lines, a report, a screenshot.
- When it started, if known.
- Who is the incident owner and their backup (from the filled-in incident template).

## Files to inspect

- [`templates/INCIDENT-RESPONSE.md`](../../../templates/INCIDENT-RESPONSE.md): the four steps (contain, assess, notify, recover) and the alert table.
- [`docs/operations.md`](../../../docs/operations.md): section 1 (secret inventory), sections 3 and 4 (rotation runbooks), section 5 (restore drill), section 6 (alert runbook with the first three actions per alert).
- [`docs/13-monitoring-and-incidents.md`](../../../docs/13-monitoring-and-incidents.md).
- Code that raised the alert: [`examples/worker/src/observability.ts`](../../../examples/worker/src/observability.ts), [`honeytoken.ts`](../../../examples/worker/src/honeytoken.ts), [`audit-log.ts`](../../../examples/worker/src/audit-log.ts), [`cost-cap.ts`](../../../examples/worker/src/cost-cap.ts), or the project's equivalents.
- [`docs/10-privacy-and-gdpr.md`](../../../docs/10-privacy-and-gdpr.md) for breach notification context.

## Threats to consider

- Active attacker with a stolen key or session (canary key used, unusual admin activity).
- Tampering with records or logs (`audit_chain_broken`).
- A bad deploy that looks like an attack (`error_spike` right after a release).
- Abuse of a paid feature (`cost_cap`).
- Evidence destroyed by the response itself (restarting, rotating or restoring before snapshotting).
- Notification deadlines missed: GDPR Art. 33 requires notifying the authority within 72 hours of becoming aware of a personal data breach with risk to people (verify current guidance and jurisdiction).

## Steps

1. **Triage (minutes).** Identify the alert kind and look up its row in operations section 6. If the alert has a signature (`ALERT_WEBHOOK_SECRET`), check it before acting. Start an incident log with UTC timestamps.
2. **Preserve evidence first.** Propose a database snapshot and log export before any change.
3. **Contain (first 15 minutes).** From the template step 1, list the exact commands for: revoking sessions, pausing outbound jobs, rotating affected keys (using the rotation runbooks), tightening edge rules. Present them for approval; do not run them.
4. **Assess (first 2 hours).** Using the audit log and logs, answer: what happened, since when, which data, how many people. Separate confirmed facts from guesses.
5. **Notify.** If personal data may be affected, draft the authority notification and the message to affected people for a human and lawyer to review. Record the time the team became aware.
6. **Recover.** Propose restore from a known-good backup if needed (operations section 5), verify integrity, re-run the test suites.
7. **Learn.** Draft the post-mortem: cause, timeline, fix, and the one control that would have caught it sooner. Turn that control into a test with `feature-to-threat-tests`.

## Tests to write and run

After recovery, re-run all suites. These tests prove the alerting itself (titles verified):

- `raises the alert when the canary key is used as a Bearer token` ([`examples/worker/test/advanced.test.ts`](../../../examples/worker/test/advanced.test.ts)).
- `the scheduled check alerts when the audit chain is broken`, `raises error_spike once the rolling five-minute 5xx count reaches the threshold`, `a refusal at the cost cap raises one alert, then counts the rest`, `respects the per-kind cooldown and reports what it held back` ([`examples/worker/test/observability.test.ts`](../../../examples/worker/test/observability.test.ts)).
- `detects an edited row` and `detects a deleted middle row` ([`advanced.test.ts`](../../../examples/worker/test/advanced.test.ts)).
- After a webhook secret rotation: `accepts the previous secret while a rotation is in progress, and only then` ([`examples/worker/test/security.test.ts`](../../../examples/worker/test/security.test.ts)).
- After a `DATA_KEK` rotation: `re-wraps every data key under a new DATA_KEK without losing data` ([`advanced.test.ts`](../../../examples/worker/test/advanced.test.ts)).

Add a regression test for the root cause before closing the incident.

## Failure criteria

- Any containment or destructive action taken without human approval fails.
- Changing state before preserving evidence fails.
- A post-mortem without a concrete preventive control and its test is incomplete.
- Stating that no personal data was affected without evidence fails; say "unknown" until proven.

## Report format

```
## Incident: <short name>  (severity: <sev>, status: open | contained | resolved)
Owner: <name>   Aware since (UTC): <time>   72-hour deadline (if personal data): <time>

Timeline (UTC):
Confirmed facts:
Unknowns:
Actions proposed / approved by / done at:
| Action | Command or runbook | Approved by | Done at |
|---|---|---|---|

Data affected (what, how many, confidence):
Notifications drafted:
Root cause:
Preventive control and its test:
Tests run: <command> -> <pass>/<fail>
```
