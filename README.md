<div align="center">

# Secure MVP Playbook

**How to ship a small web product that is secure and private by default, mostly on free tiers.**

[![test](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/test.yml/badge.svg)](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/test.yml)
[![codeql](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/codeql.yml/badge.svg)](https://github.com/simxs05/secure-mvp-playbook/actions/workflows/codeql.yml)
![tests](https://img.shields.io/badge/tests-30%20passing-2ea44f)
![OWASP aligned](https://img.shields.io/badge/OWASP-aligned-000?logo=owasp)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![GDPR](https://img.shields.io/badge/GDPR-by%20design-2f4fd8)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

</div>

Small teams rarely get hacked by geniuses. They get hurt by boring things: a leaked API key, an admin account without 2FA, a signup form that turns into a spam cannon, a deploy with no way back, a privacy policy copied from a template that doesn't match the code.

This repo is the checklist I use to avoid all of that. It's written from building and running production systems, kept generic so anyone can reuse it.

## What's inside

| | |
|---|---|
| 📖 **[14 chapters](#contents)** | Each one: what goes wrong, the decisions and trade-offs, the code and tests that prove it, common mistakes, a checklist |
| 🎯 **[Threat model](docs/threat-model.md)** | STRIDE table mapping every threat to a chapter and a file |
| ✅ **[Launch checklist](checklists/launch-checklist.md)** | Copy into your launch issue, tick every box |
| 🧩 **[A working Worker](examples/worker)** | Signup with double opt-in, magic-link admin, CSRF, audit log, signed webhooks. 30 tests in the real Workers runtime with D1 |
| 🛡️ **CI you can see** | Tests, typecheck and CodeQL on every push; Dependabot weekly |
| 📄 **[Templates](templates)** | Security headers, `SECURITY.md`, one-page incident plan, GDPR privacy policy outline |

## The 10 non-negotiables

1. **2FA on every provider account**, including the founder's mailbox.
2. **Secrets only in a secret store**, one key per job, tokens scoped and expiring.
3. **Opaque sessions stored as hashes**, `__Host-` cookie, idle and absolute timeouts.
4. **Layered CSRF** and an enforced **Content-Security-Policy**.
5. **Every public form** has a server-side bot check, rate limits and double opt-in.
6. **Webhooks verified** on the raw body, with a replay window, processed idempotently.
7. **AI drafts, a human approves**, and paid calls check a daily budget first.
8. **Collect less**, self-host fonts, no cookies you don't need, a privacy policy written from the code.
9. **Encrypted backups you have restored**, with the key stored in three places.
10. **Every deploy reversible**: tested migrations, staged rollout, one-line rollback.

## How a request flows

```mermaid
flowchart LR
  U[Visitor] -->|HTTPS + HSTS| E[Edge: WAF, bot rules, rate limits]
  E --> S[Static site<br/>CSP, no cookies]
  E --> W[Worker API]
  W -->|Turnstile + rate limit| F[Forms]
  W -->|hashed session + CSRF| A[Admin]
  W --> DB[(SQL DB<br/>hashed tokens, audit log)]
  P[Email / payment provider] -->|signed webhook| W
  W -->|cost cap first| AI[AI provider]
  DB -->|encrypted, scheduled| B[(Off-site backups)]
```

## Contents

| # | Chapter |
|---|---|
| 01 | [Principles](docs/01-principles.md) |
| 02 | [Scope and stack](docs/02-scope-and-stack.md) |
| 03 | [Accounts and 2FA](docs/03-accounts-and-2fa.md) |
| 04 | [Sessions and login](docs/04-sessions-and-login.md) |
| 05 | [CSRF and security headers](docs/05-csrf-and-headers.md) |
| 06 | [Secrets and API keys](docs/06-secrets-and-keys.md) |
| 07 | [Forms and abuse](docs/07-forms-and-abuse.md) |
| 08 | [Webhooks and integrations](docs/08-webhooks.md) |
| 09 | [AI features](docs/09-ai-features.md) |
| 10 | [Data, privacy and GDPR](docs/10-privacy-and-gdpr.md) |
| 11 | [Backups and recovery](docs/11-backups.md) |
| 12 | [Shipping changes safely](docs/12-shipping-safely.md) |
| 13 | [Monitoring and incidents](docs/13-monitoring-and-incidents.md) |
| 14 | [Launch](docs/14-launch.md) |
| ⊕ | [Threat model](docs/threat-model.md) |

## How to use it

- **Starting a product?** Read chapters 01 to 03, then keep the [launch checklist](checklists/launch-checklist.md) open while you build.
- **Already live?** Go straight to the checklist; every unticked box is a ticket.
- **Writing code?** Run the [example Worker](examples/worker) locally in mock mode (`npm test`, `npx wrangler dev`) and copy what you need. Each module is small, typed and tested.

## Sources

[OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) (Session Management, CSRF, HTTP Headers, CSP), [Standard Webhooks](https://www.standardwebhooks.com/), Cloudflare and provider documentation, GDPR and Greek Law 3471/2006 on electronic communications. Practical guidance, not legal advice.

## Author

**Simon Kostorrizos** · Athens, Greece · IT, systems and security-minded engineering

I build, secure and run the systems small teams depend on: internal tools and web apps, cloud infrastructure, CRM and automation, email infrastructure, and AI workflows with a human in the loop. Most recently I was Head of RevOps & IT at a B2B agency, where I owned the technical side end to end, from infrastructure and access control to the production platform every client ran on.

What I care about:

- **Shipping real software safely:** tests, migrations, staged deploys and a rollback for everything.
- **Security as a default:** least privilege, secrets handled properly, privacy by design.
- **Leverage:** replacing manual work and tool sprawl with one system people trust.
- **Learning fast:** I build with AI coding agents and I'm always looking to grow under strong engineers.

Open to roles in IT, internal tools / platform engineering, security-focused engineering, RevOps and AI automation (remote or Athens).

[LinkedIn](https://www.linkedin.com/in/simon-kostorrizos) · [elestrium.com](https://elestrium.com)
