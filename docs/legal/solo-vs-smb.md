# Solo builder vs SMB: what you need, and when

> **Not legal or tax advice.** A decision table, checked on 2026-12-22, built on the verified pages for [Greece](greece.md), the [EU](eu.md) and the [US](us.md). Insurance needs and employment rules depend on your country and contracts; ask a broker, a lawyer and an accountant.

"Solo" means one person selling services or a small SaaS, no staff. "SMB" means employees or regular contractors working on client systems.

## Day one vs when you grow

| Item | Solo builder, day one | SMB with staff or contractors | Where it differs by jurisdiction |
|---|---|---|---|
| Business registration and tax number | Required before the first invoice | Company form chosen for liability and tax | Greece: sole proprietor vs ΙΚΕ/ΟΕ/ΕΕ ([greece.md](greece.md#1-legal-form-who-signs-and-who-is-liable)); US: state registration, EIN, ask an accountant |
| Invoicing set-up | Compliant invoices, VAT treatment per client | Same, plus approval and records process | Greece: myDATA and mandatory B2B e-invoicing ([greece.md](greece.md#2-invoicing-mydata-and-mandatory-b2b-e-invoicing)); EU: reverse charge wording ([eu.md](eu.md#vat-for-b2b-services)); [checklist](../../templates/invoice-checklist-greece-eu.md) |
| MSA + SOW per client | Yes | Yes, plus a contract owner who tracks renewals and change orders | Governing-law notes in the [MSA template](../../templates/msa-template.md) |
| DPA with each client whose personal data you touch | Yes (GDPR Art. 28(3)) | Yes | US clients: add the [CCPA addendum](../../templates/ccpa-service-provider-addendum.md) when the client is a CCPA "business" ([us.md](us.md#privacy-contracts)) |
| DPAs signed with your own sub-processors (hosting, AI, email) | Yes: accept each vendor's DPA and list it | Yes, plus a review when anyone adds a tool | [Sub-processors](subprocessors-and-transfers.md) |
| Records of processing (GDPR Art. 30) | Keep a simple one: it doubles as your DPA annex | Required unless the Art. 30(5) exemption applies, which is narrow for anyone processing client data routinely | Exemption is being widened ([eu.md](eu.md#gdpr-contracts)) |
| DPO (GDPR Art. 37(1)) | Usually not required; write down why | Required only for large-scale monitoring or large-scale special-category data as a core activity, or a public body | EU only |
| Professional indemnity / E&O insurance | Strongly worth pricing; some clients require it in the MSA | Usually needed; match the cover to the liability cap you sign | Ask a broker; no statutory requirement verified here for software services |
| Cyber insurance | Optional; compare with your client contracts | Worth it once you hold client credentials or data at scale | Ask a broker |
| Confidentiality and IP assignment from people who work for you | Not applicable | **Required** for every employee and contractor, in writing, before access | US: a written, signed assignment is needed for contractors' code ([us.md](us.md#contractor-agreements-and-who-owns-the-code)) |
| Contractor vs employee check | Check your own retainers don't look like employment | Check every contractor relationship | Greece: σύμβαση έργου vs εξαρτημένη εργασία ([greece.md](greece.md#5-contract-law-points)); US: IRS and DOL tests ([us.md](us.md#contractor-agreements-and-who-owns-the-code)) |
| Access register and offboarding | Your own accounts, MFA, a vault | Per-person access register, offboarding the same day | [Chapter 28](../28-team-secrets-and-access.md), [offboarding checklist](../../templates/offboarding-checklist.md) |
| AI disclosure in client chatbots | Configure it when you are the provider | Same, plus a review step before launch | EU AI Act Art. 50 from 2 August 2026 ([eu.md](eu.md#ai-act-transparency-for-chatbots-and-generated-content)) |
| Accessibility | Offer it as a deliverable | If you sell online yourself, check whether you are above the microenterprise exemption | EU: EAA ([eu.md](eu.md#accessibility)); US: ADA ([us.md](us.md#accessibility-ada)) |
| Consumer sales (B2C SaaS) | Withdrawal consent and button at checkout | Same | EU: [eu.md](eu.md#consumers-withdrawal-for-digital-content-and-services); Greece: Law 2251/1994 |

## The short version

**Solo, first client:** registration and a compliant invoice, MSA + SOW + DPA signed before work, your vendors' DPAs accepted, a one-page record of processing, a priced quote for professional indemnity insurance, and a liability cap you could survive.

**SMB, first hire or contractor:** all of the above, plus a written confidentiality and IP assignment from each person before they get access, an access register and same-day offboarding, a contractor-status check, and insurance sized to the caps in your contracts.

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
