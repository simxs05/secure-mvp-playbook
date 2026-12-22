# Sub-processor list · [Provider / Product]

> **Template, not legal advice.** Publish it (a page or a shared document), version it, and notify customers before changes. Background: [`docs/legal/subprocessors-and-transfers.md`](../docs/legal/subprocessors-and-transfers.md). Vendors in examples are illustrations only ([DISCLOSURE.md](../DISCLOSURE.md)).

**Version:** [N] · **Last updated:** [DATE] · **Change notices:** subscribe at [EMAIL / LINK]; we give [14 / 30] days' notice before a new sub-processor processes customer personal data.

## A. Sub-processors engaged by us

| Vendor (legal entity) | Service and purpose | Personal data | Processing location | Transfer mechanism | DPA link | Retention at vendor | Added |
|---|---|---|---|---|---|---|---|
| [Hosting provider, Inc.] | [Application hosting] | [All customer data in transit and at rest] | [EU region / country] | [None needed (EEA) / DPF certified / SCCs Module 3] | [URL to vendor DPA] | [Until deleted by us] | [DATE] |
| [AI provider, Inc.] | [LLM inference for feature X] | [Prompt text, which may include message content] | [Country] | [DPF certified + SCCs] | [URL] | [N days for abuse monitoring] | [DATE] |
| [Email delivery provider] | [Transactional email] | [Email address, message content] | [Country] | [...] | [URL] | [...] | [DATE] |

## B. Processors contracted directly by the customer (configured by us)

| Vendor | What we configure | Personal data | Location | Notes |
|---|---|---|---|---|
| [Automation platform] | [Workflows in the customer's instance] | [Execution payloads] | [Region chosen by customer] | [Customer's own DPA with vendor applies] |

## Change history

| Date | Change | Notice sent |
|---|---|---|
| [DATE] | [Added X for Y] | [DATE] |

## Checks before adding a vendor

- [ ] Signed or accepted DPA on file, version date recorded
- [ ] Transfer mechanism confirmed (DPF list checked for the exact entity, or SCCs in the DPA)
- [ ] Region chosen where the vendor offers one
- [ ] Data sent to it minimised; retention known
- [ ] Privacy policy and record of processing updated ([`security/data-inventory.json`](../security/data-inventory.json))
- [ ] Customers notified with the required notice period
