# Launch checklist

Copy into the launch issue and tick every box. A box you can't tick is a launch blocker or a written, accepted risk.

## Accounts
- [ ] 2FA on hosting, DNS/registrar, email provider, GitHub, Slack, founder mailbox
- [ ] Recovery codes stored in a password manager
- [ ] Hosting account pinned in deploy config

## Secrets
- [ ] Secrets only in the platform / CI secret store; secret scan in pre-commit and CI
- [ ] One key per job; deploy tokens scoped and expiring
- [ ] Rotation date written down

## App
- [ ] Sessions: opaque, hashed, `__Host-` cookie, idle + absolute timeout, sign out everywhere
- [ ] CSRF: token + `Sec-Fetch-Site`/`Origin` check; no state change on GET
- [ ] Security headers enforced (CSP out of report-only)
- [ ] Forms: server-side bot check, rate limits, honeypot, email validation
- [ ] Double opt-in, hashed single-use tokens, working unsubscribe
- [ ] Webhooks: raw-body signature check, replay window, idempotent by event ID
- [ ] AI: human approval for anything customer-facing; daily cost cap

## Data
- [ ] Privacy policy matches the code; no unnecessary cookies; fonts self-hosted
- [ ] Retention written and enforced
- [ ] Encrypted backup restored once; key stored in three places

## Release
- [ ] Migrations tested on a copy
- [ ] Tests incl. tenant isolation pass; baseline ZAP scan clean
- [ ] Staged rollout plan and one-line rollback tested
- [ ] Alerts wired; incident page written; audit log on
