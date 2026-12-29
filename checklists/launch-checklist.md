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

## Performance and scale
- [ ] Main lists indexed and explained as the real role; every list has a maximum ([30](../docs/30-performance-and-caching.md))
- [ ] Private responses send `private, no-store`; two-user and signed-out cache test passes
- [ ] Slow work runs in a queue, is idempotent, can't be finished by a worker that lost its lease, and alerts when a job fails for good ([31](../docs/31-scaling-and-load-testing.md))
- [ ] Load test on staging at your expected peak, paid APIs mocked, provider rules followed (Vercel Hobby or Pro: test `next start` in a container elsewhere)
- [ ] Own SMTP set and auth email limits raised

## Reliability and spend
- [ ] A hard stop set at every provider that has one, alerts at the rest ([32](../docs/32-reliability-and-spending-limits.md))
- [ ] Separate keys and limits for development, preview and production
- [ ] External uptime check and a heartbeat for each cron job
- [ ] Spending-limit errors alert and are never retried; AI budget reserves the worst case
- [ ] Free plan and trials have their own daily AI budget, separate from paying customers ([33](../docs/33-billing-and-subscriptions.md#one-person-twenty-free-accounts))
- [ ] Kill switches for AI, email, SMS and sign-ups, each tried once

## Money and consumers
- [ ] One function decides access for every subscription status, refund and dispute ([33](../docs/33-billing-and-subscriptions.md))
- [ ] Failed payments: retries, emails, grace period and final state set; nightly reconciliation runs and alerts on duplicate subscriptions
- [ ] Price, period, first charge and renewal beside the pay button; consent stored ([34](../docs/34-consumer-law-and-honest-ux.md))
- [ ] Online sign-ups can cancel online, tested end to end; EU withdrawal function live
- [ ] No invented testimonials, counts, logos or timers
- [ ] The bot says it is AI and has a fixed, tested crisis reply

## Quality and cleanup
- [ ] Sign-up, login and payment pass axe, a keyboard pass and a screen reader pass ([36](../docs/36-accessibility-and-search.md))
- [ ] Test accounts, seeded rows, debug routes, public source maps and placeholder text removed
- [ ] No stray `noindex` in production; staging and previews need login
- [ ] Activation event defined and measured; support address visible ([35](../docs/35-from-idea-to-paying-users.md))
- [ ] Mobile app: the submission checklist in [37](../docs/37-mobile-apps-and-stores.md)

## Release
- [ ] Migrations tested on a copy
- [ ] Tests incl. tenant isolation pass; baseline ZAP scan clean
- [ ] Staged rollout plan and one-line rollback tested
- [ ] Alerts wired; incident page written; audit log on
