# Threat models by app type

The [baseline threat model](../threat-model.md) covers what every MVP in this playbook shares: a marketing site, a small API, a SQL database, a newsletter, an admin panel and webhooks. Real products add their own attack surface. These profiles list the extra threats for four common app types, the control for each, and where this repo covers it.

Each profile is honest about coverage. "Not in this repo" means the playbook does not ship code or a test for it, and you need to build or buy the control yourself.

| Profile | Use it if you are building | The threat that matters most |
|---|---|---|
| [AI SaaS](ai-saas.md) | A product that sends user content to a model, does retrieval (RAG), or lets an agent call tools | A document or web page tells the model to leak another tenant's data or run a tool |
| [Marketplace with payments](marketplace-payments.md) | Buyers, sellers, orders, payouts | An attacker takes over a seller account and changes the payout bank details |
| [B2B CRM](b2b-crm.md) | Multi-tenant business records, imports, integrations, SSO | One customer sees another customer's records, or a fired employee keeps access |
| [Consumer social](consumer-social.md) | Profiles, posts, messages, uploads, public users | Harassment, spam, location leaks and account recovery takeover |

## How to use a profile

1. Start with the [baseline](../threat-model.md). Every row there still applies.
2. Pick the profile closest to your app. If you are two types (an AI CRM, a marketplace with chat), read both.
3. For each row, decide: built, planned, or accepted risk. Write the decision down next to the row in your own copy, with a date.
4. Rows marked "not in this repo" are your build list. Add a test for each one when you build it, the way the examples do.
5. Re-read the profile when you add a feature that touches money, files, AI, or another tenant's data, and once a year ([operations](../operations.md#yearly)).

The STRIDE categories are the same as in the baseline: **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of service, **E**levation of privilege.

---

[Threat model](../threat-model.md) · [Operations](../operations.md) · [Contents](../../README.md#contents)
