---
name: privacy-review
description: Use when a change adds or changes personal data fields, cookies, localStorage or sessionStorage keys, third-party hosts, scripts, fonts or SDKs, logs, analytics, exports, retention or deletion, or a new data processor. Also use before updating a privacy policy. Produces a data inventory delta and the exact policy changes needed.
---

# privacy-review

Follow [AGENTS.md](../../../AGENTS.md) section 5. Background: [chapter 10](../../../docs/10-privacy-and-gdpr.md) and [chapter 17](../../../docs/17-privacy-policy-and-terms.md). This is engineering input to a privacy policy, not legal advice.

## Inputs

- The diff or feature description.
- The current privacy policy and cookie list of the target product, if any.
- The deployed or local URL to audit, if available.

## Files to inspect

- In the target project: schema and migrations (new columns), forms, logging calls, analytics or SDK imports, `<script>` and `<link>` tags, cookie and storage writes, export and delete handlers, cron jobs that purge data.
- Tools and references in this repo:
  - [`examples/privacy-audit/`](../../../examples/privacy-audit) (`audit.mjs`): lists real cookies, storage keys and third-party hosts from a browser.
  - [`examples/worker/src/observability.ts`](../../../examples/worker/src/observability.ts): log redaction to copy.
  - [`examples/worker/src/gpc.ts`](../../../examples/worker/src/gpc.ts): Global Privacy Control handling.
  - [`examples/worker/src/crypto-shred.ts`](../../../examples/worker/src/crypto-shred.ts): deletion by key destruction.
  - [`templates/privacy-policy.md`](../../../templates/privacy-policy.md), [`templates/dpa-checklist.md`](../../../templates/dpa-checklist.md).
  - [`docs/19-more-attack-surfaces.md`](../../../docs/19-more-attack-surfaces.md) (account deletion and data export, logs without personal data).

## Threats to consider

- New personal data with no purpose, no retention period, or no deletion path.
- Personal data in logs, error trackers, URLs or query strings.
- Third-party hosts (fonts, CDNs, embeds, chat widgets) that receive visitor IPs without being in the policy or a DPA.
- Non-essential cookies or storage set before consent, or ignoring `Sec-GPC: 1`.
- Exports that include other users' data, or deletes that leave copies in backups, logs or processors without saying so.
- Data sent to an AI provider without being disclosed or minimized.
- Security tuning published in the policy (rate limit numbers, bot rules).

## Steps

1. Build the data inventory delta: field, purpose, legal basis (to confirm with a human), where stored, who receives it, retention, deletion path.
2. Run the privacy audit against the page: `cd examples/privacy-audit && npm install && npx playwright install chromium && node audit.mjs <url> --json`. Compare cookies, storage and hosts with the policy.
3. Check logs and errors for personal data; use the redaction helper pattern.
4. Check export and deletion cover the new data.
5. Write the exact policy and cookie table changes as a patch against `templates/privacy-policy.md` or the product's policy.
6. List new processors that need a DPA ([`templates/dpa-checklist.md`](../../../templates/dpa-checklist.md)).

## Tests to write and run

Model on (titles verified):

- `finds cookies, storage and third-party hosts` in [`examples/privacy-audit/test/audit.test.mjs`](../../../examples/privacy-audit/test/audit.test.mjs) (`npm test` in `examples/privacy-audit`).
- `scrubs emails, IPs, bearer tokens, JWTs and known key formats from strings` and `drops sensitive fields whole, at any depth, and keeps the rest` in [`examples/worker/test/observability.test.ts`](../../../examples/worker/test/observability.test.ts).
- `drops optional cookies and says so when Sec-GPC: 1 is sent` in [`examples/worker/test/advanced.test.ts`](../../../examples/worker/test/advanced.test.ts).
- `makes data unreadable after shredding and records the shredding` in the same file.
- `stores no raw email in rate-limit keys` in [`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts).

For a new field, add a test that the export includes it and the delete removes or shreds it.

## Failure criteria

- New personal data without a retention period, a deletion path and a policy update fails.
- A third-party host found by the audit and missing from the policy fails.
- Personal data in a log line fails.
- Legal basis and jurisdiction choices are always "for a human to confirm"; never state them as settled.

## Report format

```
## Privacy review: <change>
Data inventory delta:
| Field / cookie / host | Purpose | Stored where | Shared with | Retention | Deletion path | In policy? |
|---|---|---|---|---|---|---|

Privacy audit output (cookies, storage, hosts):
Policy changes needed (exact text):
DPAs needed:
Tests run: <command> -> <pass>/<fail>
For a human / lawyer to confirm:
```
