# HIPAA and health data

> **Not legal advice.** Checked in December 2026 against the HIPAA regulations (45 CFR Parts 160 and 164), HHS guidance and vendors' own pages. Vendor plans change often; confirm on the vendor's page and get the BAA signed before any PHI flows. Vendors are named as examples, not endorsements ([DISCLOSURE.md](../../DISCLOSURE.md)).

**The short version for MVPs and automations: keep health data out unless the whole chain is ready for it.** Health data is a special category under GDPR (Art. 9) and protected health information (PHI) under HIPAA in the US. Both raise the bar for every tool that touches it, and most quick-build tools (hosted automation platforms, spreadsheets, chat widgets, many AI features) aren't set up for it on their default plans.

## When HIPAA applies to you

HIPAA applies to **covered entities** (health plans, clearinghouses, and providers that bill electronically) and to their **business associates**: anyone who creates, receives, maintains or transmits PHI on their behalf. That includes **subcontractors** of a business associate (45 CFR 160.103). If you build or run a system for a clinic that handles patient calls, bookings or records, you are almost certainly a business associate, and so is every vendor in your chain that touches PHI.

A business associate needs a **business associate agreement (BAA)** before receiving PHI: covered entity with business associate (45 CFR 164.502(e), 164.504(e)), and business associate with each subcontractor (164.504(e)(5), 164.314(a)). A business associate must report breaches of unsecured PHI to the covered entity without unreasonable delay and **no later than 60 calendar days** after discovery (164.410).

Encryption doesn't get a vendor off the hook: HHS says a cloud provider that stores encrypted ePHI is a business associate **even if it has no decryption key** ([HHS FAQ](https://www.hhs.gov/hipaa/for-professionals/faq/2076/if-a-csp-stores-only-encrypted-ephi-and-does-not-have-a-decryption-key-is-it-a-hipaa-business-associate/index.html)).

## Which vendors sign BAAs, and on what terms (December 2026)

| Vendor | BAA? | Conditions, per the vendor |
|---|---|---|
| OpenAI API | Yes | Self-serve request in organisation settings once the org has an established API usage history; email route if not yet eligible; only covered endpoints; ChatGPT Business is not covered ([OpenAI](https://help.openai.com/en/articles/8660679-how-can-i-get-a-business-associate-agreement-baa-with-openai)) |
| Anthropic API | Yes | For a HIPAA-ready API organisation enabled through sales; some features are excluded (for example batch and file features); consumer plans not covered ([Anthropic](https://support.claude.com/en/articles/8114513-business-associate-agreements-baa-for-commercial-customers)) |
| Supabase | Yes | At least the Team plan plus the HIPAA add-on and high-compliance projects ([Supabase shared responsibility](https://supabase.com/docs/guides/deployment/shared-responsibility-model)) |
| Vercel | Yes | Eligible Pro (paid add-on) and Enterprise customers ([Vercel compliance](https://vercel.com/docs/security/compliance)) |
| Twilio | Yes | Security Edition or Enterprise Edition, and only HIPAA-eligible products ([Twilio](https://www.twilio.com/en-us/hipaa)) |
| Google Workspace | Yes | The admin accepts the BAA in the Admin console; only services on Google's HIPAA included-functionality list are covered ([Google](https://knowledge.workspace.google.com/admin/compliance/hipaa-compliance-with-google-workspace-and-cloud-identity)) |
| Cloudflare | Offered | The page doesn't name a plan; ask sales ([Cloudflare](https://www.cloudflare.com/trust-hub/hipaa/)) |
| n8n Cloud | No official offer found | Self-host on infrastructure covered by your own BAAs instead |

Two traps: **features inside a covered product may be excluded** (read the list of covered services or endpoints), and **a BAA on one plan doesn't cover another**. A consumer chat app, a free-tier database or a personal automation account is not covered because the company "is HIPAA compliant".

## Designing to keep PHI out

If the product doesn't need health data, design so it never arrives:

- **Don't ask.** Booking forms collect name, contact and a time; a free-text "reason for visit" box invites PHI. Use fixed categories or nothing.
- **Tell people.** A line on forms and the chat widget: "Please don't share medical details here."
- **Filter before storing.** Drop free text you don't need. Don't rely on AI redaction as the only control; treat it as a filter, not a boundary ([chapter 09](../09-ai-features.md)).
- **Minimise logs.** Automation execution logs and transcripts keep full payloads by default ([chapter 20](../20-automation-platforms.md)). Prune them and don't store call recordings unless needed.

If you do need PHI: every vendor in the path has a signed BAA on the right plan, covered features only; access is individual with MFA and logging; retention is short; and the covered entity runs its own HIPAA programme (risk analysis, policies, training). Don't call a workflow "HIPAA compliant": describe its safeguards and its BAAs.

## Health data under GDPR

In the EU, health data is special-category data (Art. 9): processing needs a condition under Art. 9(2) on top of a lawful basis, and a DPIA is likely (Art. 35). Put the extra measures in the DPA annex for that service ([DPA](dpa.md#the-annex-per-service)).

## Sources

45 CFR 160.103, 164.314, 164.410, 164.502(e), 164.504(e) ([eCFR](https://www.ecfr.gov/current/title-45/section-164.410)) · [HHS FAQ on cloud providers and encrypted ePHI](https://www.hhs.gov/hipaa/for-professionals/faq/2076/if-a-csp-stores-only-encrypted-ephi-and-does-not-have-a-decryption-key-is-it-a-hipaa-business-associate/index.html) · GDPR Arts. 9, 35 · vendor pages linked in the table

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
