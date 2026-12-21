# Threat model

A one-page STRIDE model for a typical MVP: static marketing site, a small API on edge functions, a SQL database, a newsletter, an admin panel, and email/payment webhooks. Each threat maps to the chapter and the code that handles it.

## Assets

Subscriber and customer personal data · admin accounts · provider accounts (hosting, DNS, email, code) · API keys and secrets · the sending domain's reputation · the monthly bill.

## Trust boundaries

Browser ↔ edge · edge ↔ database · our API ↔ third-party providers (email, bot check, AI) · providers → our webhooks · people ↔ provider accounts.

## Threats

| | Threat | Example | Mitigation | Where |
|---|---|---|---|---|
| **S**poofing | Stolen or fixed admin session | Session ID leaked in a log | Opaque hashed IDs, `__Host-` cookie, new ID on login, timeouts | [04](04-sessions-and-login.md), `session.ts` |
| | Forged webhook | Fake "complaint" unsubscribes contacts | HMAC on raw body, replay window | [08](08-webhooks.md), `webhook-verify.ts` |
| | Session cookie theft | Infostealer copies the admin's cookie | Short-lived cookies bound to a hardware key (DBSC), passkeys | [22](22-advanced-techniques.md) |
| | Provider account takeover | Phished inbox → reset hosting password | 2FA on the whole account chain | [03](03-accounts-and-2fa.md) |
| **T**ampering | CSRF on admin actions | Hidden form triggers export | Fetch Metadata + Origin + per-session token | [05](05-csrf-and-headers.md), `csrf.ts` |
| | Malicious schema change | Broken migration corrupts data | Versioned, tested migrations; backups | [11](11-backups.md), [12](12-shipping-safely.md) |
| **R**epudiation | "I didn't export that" | Unclear who did what | Append-only audit log | [13](13-monitoring-and-incidents.md) |
| | Audit rows edited or deleted | Insider removes the row showing their export | Hash-chained audit log, verified on a schedule, head anchored outside the app | [22](22-advanced-techniques.md), `audit-log.ts` |
| **I**nformation disclosure | Account / subscriber enumeration | "Already subscribed" message | Same response for every outcome | [04](04-sessions-and-login.md), [07](07-forms-and-abuse.md) |
| | Leaked secrets | Key committed to git | Secret stores only, scanning, rotation | [06](06-secrets-and-keys.md) |
| | Rotation never happens | Ex-contractor still holds the webhook secret a year later | Inventory with a cadence, two-key overlap for webhook secret and master key | [Operations](operations.md), `webhook-verify.ts`, `crypto-shred.ts` |
| | Database leak | Dump of tokens and sessions | Tokens and session IDs stored only as hashes | [04](04-sessions-and-login.md), [07](07-forms-and-abuse.md) |
| | Erased user's data in backups | Restored backup brings back a deleted user | Per-user keys, crypto-shredding | [22](22-advanced-techniques.md), `crypto-shred.ts` |
| | Intrusion goes unnoticed | Leaked config key used weeks later | Decoy paths and a canary key that alert | [22](22-advanced-techniques.md), `honeytoken.ts` |
| | Third-party data transfer | Fonts loaded from a US CDN | Self-hosted assets, strict CSP | [05](05-csrf-and-headers.md), [10](10-privacy-and-gdpr.md) |
| **D**enial of service | List bombing via signup form | Bot submits 10,000 addresses | Bot check, rate limits per IP and email, double opt-in | [07](07-forms-and-abuse.md) |
| | Bill shock | AI call in a loop | Daily cost cap checked before each call | [02](02-scope-and-stack.md), `cost-cap.ts` |
| | Backup that doesn't restore | Dump fails to load on the day it is needed | Scripted restore drill with row counts and audit-chain check | [11](11-backups.md), [Operations](operations.md#5-runbook-restore-drill), `restore-drill.sh` |
| **E**levation of privilege | Prompt injection drives a tool | Email tells the agent to forward data | Human approval, minimal tool scopes | [09](09-ai-features.md) |
| | Poisoned or changed MCP tool | Tool description tells the agent to read SSH keys | Review and pin tool definitions by hash, least privilege, sandboxing | [23](23-ai-agents-and-mcp.md) |
| | Tenant crossover | Missing filter shows another customer's data | Isolation tests in CI | [12](12-shipping-safely.md) |

## Beyond the baseline

| For | Read |
|---|---|
| Extra threats for an AI SaaS, a marketplace with payments, a B2B CRM or a consumer social app | [Threat models by app type](threat-models/README.md) |
| Keeping these mitigations working after launch: secret inventory, rotation, restore drills, alert runbooks | [Operations](operations.md) |

## Out of scope

Nation-state attackers, physical attacks on provider data centres, and bugs inside the providers' own platforms. Those are real, but they are not where a small team's next hour of work pays off.

---

[← AI agents and MCP](23-ai-agents-and-mcp.md) · [Contents](../README.md#contents)
