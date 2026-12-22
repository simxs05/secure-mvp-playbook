# 13 · Monitoring and incidents

## What goes wrong

- An admin account is used from a new country at 3am. Nobody notices for two weeks.
- Webhook signature failures jump from zero to hundreds an hour (someone is probing). Nobody notices.
- A breach is discovered, and the team spends the first hour working out who can even lock the accounts.

## The decisions

### An append-only audit log

Every security-relevant admin action writes a row: logins, exports, bulk deletes, sends to the full list, permission and key changes, "sign out everywhere". The application code has no path that updates or deletes audit rows. Keep it for at least 12 months.

### Alert on the unusual, not on everything

| Signal | Example threshold |
|---|---|
| Failed logins / magic-link requests | > 10 per hour for one account or IP |
| Admin login from a new country or at odd hours | Any |
| Webhook signature failures | > 5 per hour |
| Sign-ups | 3x the 7-day average |
| Backup job | Any failure |
| Paid API spend | 2x the 7-day average |

Send alerts to a channel someone reads, with a link to the relevant log. Fewer, better alerts get acted on.

### A one-page incident plan, in the repo

When something happens, nobody reads a 30-page policy. The [template](../templates/INCIDENT-RESPONSE.md) fits on one page:

1. **Contain (15 minutes):** lock admin accounts, kill all sessions, pause sending and jobs, rotate affected keys.
2. **Assess (2 hours):** what, since when, which data, how many people. Preserve logs and a snapshot first.
3. **Notify:** under GDPR, a personal-data breach with risk to people goes to the data protection authority **within 72 hours**, and to the people affected if the risk is high.
4. **Recover and learn:** restore if needed, write a short post-mortem, ship the one change that prevents a repeat.

Run it as a 30-minute drill once a year.

## In this repo

- `audit_log` in [`migrations/0001_init.sql`](../examples/worker/migrations/0001_init.sql) (hash chain added in `0002_advanced.sql`) and the `audit()` helper in [`src/index.ts`](../examples/worker/src/index.ts), which writes through [`src/audit-log.ts`](../examples/worker/src/audit-log.ts) ([chapter 22](22-advanced-techniques.md)). Test: *requires a session and a valid CSRF token for state-changing actions* checks that `login` and `export_subscribers` are both recorded.
- [`src/observability.ts`](../examples/worker/src/observability.ts): `log()` writes one JSON line per event and redacts by default (secrets, tokens, cookies, emails, IPs, long hex and base64); `alert()` posts a Slack-compatible `{text}` message to the optional `ALERT_WEBHOOK_URL`, signed like Standard Webhooks when `ALERT_WEBHOOK_SECRET` is set, at most once per kind per 15 minutes (claimed atomically in D1); if the POST fails, the claim is shortened so the kind is retried after a minute instead of staying muted for the whole cooldown. Alert kinds: `honeypot`, `canary_key`, `cost_cap` (`reserveBudgetOrAlert`), `error_spike` (5xx count over a rolling 5 minutes, `ERROR_SPIKE_THRESHOLD`, default 20), `audit_chain_broken` and `audit_check_failed` (crons in `wrangler.toml`: every 30 minutes the rows added since the last checkpoint, daily the whole chain; a check that throws raises `audit_check_failed`, so silence never looks like "ok"). `GET /healthz` returns `{ok, db}` only. Tests: [`test/observability.test.ts`](../examples/worker/test/observability.test.ts).
- [`scripts/restore-drill.sh`](../examples/worker/scripts/restore-drill.sh): exports D1, restores into a scratch local database, checks row counts, the audit chain, today's migrations and `/healthz`. Local by default; remote needs `--remote --yes-read-production` and is read-only.
- `revokeAllSessions()` in [`src/session.ts`](../examples/worker/src/session.ts) is the "kill all sessions" step.
- [Operations](operations.md): the monthly, quarterly and yearly checks (including an alert test and an incident drill), and the first three actions for each alert kind.
- [Threat models by app type](threat-models/README.md): the extra threats to watch for in an AI SaaS, a marketplace, a B2B CRM or a consumer social app.

## Checklist

- [ ] Append-only audit log for admin actions, kept 12 months
- [ ] A short list of high-signal alerts going to a real channel
- [ ] One-page incident plan in the repo, drilled once a year
- [ ] Everyone knows the 72-hour GDPR clock

---

[← Shipping changes safely](12-shipping-safely.md) · [Contents](../README.md#contents) · [Launch →](14-launch.md)
