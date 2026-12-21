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
| | Provider account takeover | Phished inbox → reset hosting password | 2FA on the whole account chain | [03](03-accounts-and-2fa.md) |
| **T**ampering | CSRF on admin actions | Hidden form triggers export | Fetch Metadata + Origin + per-session token | [05](05-csrf-and-headers.md), `csrf.ts` |
| | Malicious schema change | Broken migration corrupts data | Versioned, tested migrations; backups | [11](11-backups.md), [12](12-shipping-safely.md) |
| **R**epudiation | "I didn't export that" | Unclear who did what | Append-only audit log | [13](13-monitoring-and-incidents.md) |
| **I**nformation disclosure | Account / subscriber enumeration | "Already subscribed" message | Same response for every outcome | [04](04-sessions-and-login.md), [07](07-forms-and-abuse.md) |
| | Leaked secrets | Key committed to git | Secret stores only, scanning, rotation | [06](06-secrets-and-keys.md) |
| | Database leak | Dump of tokens and sessions | Tokens and session IDs stored only as hashes | [04](04-sessions-and-login.md), [07](07-forms-and-abuse.md) |
| | Third-party data transfer | Fonts loaded from a US CDN | Self-hosted assets, strict CSP | [05](05-csrf-and-headers.md), [10](10-privacy-and-gdpr.md) |
| **D**enial of service | List bombing via signup form | Bot submits 10,000 addresses | Bot check, rate limits per IP and email, double opt-in | [07](07-forms-and-abuse.md) |
| | Bill shock | AI call in a loop | Daily cost cap checked before each call | [02](02-scope-and-stack.md), `cost-cap.ts` |
| **E**levation of privilege | Prompt injection drives a tool | Email tells the agent to forward data | Human approval, minimal tool scopes | [09](09-ai-features.md) |
| | Tenant crossover | Missing filter shows another customer's data | Isolation tests in CI | [12](12-shipping-safely.md) |

## Out of scope

Nation-state attackers, physical attacks on provider data centres, and bugs inside the providers' own platforms. Those are real, but they are not where a small team's next hour of work pays off.

---

[← Advanced Supabase, Vercel, Cloudflare](21-advanced-platforms.md) · [Contents](../README.md#contents)
