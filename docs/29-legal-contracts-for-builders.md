# 29 · Legal contracts for builders: MSA, SOW, DPA, SaaS terms, payments, tax basics

> **Not legal or tax advice.** This chapter is an engineer's map of the paperwork around a small software business, checked against primary sources in December 2026. Contract law, tax and data protection depend on where you and your client are, and they change. Use it to ask better questions, then have a lawyer review your contracts and an accountant review your invoicing and tax set-up before you rely on them.

Security work fails quietly when the paperwork is wrong: you build a chatbot that processes a client's customers' data without a DPA, you ship the work without a written acceptance step and the client disputes the card payment, you sign a contract that makes you liable for a provider's outage, or you hand over code you never formally assigned. This chapter covers the documents a freelancer, a small studio or a SaaS builder needs, what each must contain, and where the traps are. The focused pages in [`docs/legal/`](legal/README.md) go deeper; the [templates](../templates) give you fresh, generic starting points with drafting notes.

## The document stack

| You are... | Documents | Why |
|---|---|---|
| A freelancer or studio building or running something for a client | **MSA** (the relationship) + one **SOW** per project + a **DPA** if you touch the client's personal data | The MSA holds the terms that rarely change; each SOW holds scope, price, acceptance and timeline; GDPR Art. 28(3) requires a processor contract |
| A SaaS product selling to businesses | **Terms of service** (often an online MSA), a **DPA** offered to customers, a **sub-processor list**, the **privacy policy** | Your customers are controllers of the data they put in; you are their processor |
| A SaaS product selling to consumers | **Terms of use** + **privacy policy** ([chapter 17](17-privacy-policy-and-terms.md)) | Consumer law limits what the terms can say; you are the controller |
| Anyone taking card payments | A **refund policy**, a clear **statement descriptor**, records of acceptance | So disputes are rare and winnable ([payments and chargebacks](legal/payments-and-chargebacks.md)) |
| Anyone touching US health data for a covered entity | A **BAA** on top of everything else, and vendors that sign one | HIPAA requires it ([health data](legal/hipaa-and-health-data.md)) |

A separate NDA is usually unnecessary once an MSA with a confidentiality clause is signed. Sign a short NDA only if you need to see confidential material before the MSA exists.

## The pages

| Page | What it covers |
|---|---|
| [MSA](legal/msa.md) | Every clause a services agreement needs, common traps, what to negotiate |
| [SOW and change requests](legal/sow-and-change-requests.md) | Scope, deliverables, acceptance testing, deemed acceptance, change orders |
| [DPA](legal/dpa.md) | GDPR Art. 28(3) clause by clause, breach timelines, audits, deletion, the annex per service |
| [Sub-processors and international transfers](legal/subprocessors-and-transfers.md) | The list, change notices, SCCs 2021/914 modules, UK IDTA and Addendum, EU-US Data Privacy Framework |
| [Terms for SaaS](legal/terms-for-saas.md) | ToS vs MSA vs click-wrap, enforceability basics, B2B vs consumer |
| [Payments and chargebacks](legal/payments-and-chargebacks.md) | Prevention, evidence, Stripe dispute mechanics, 3D Secure |
| [International clients: tax basics](legal/international-clients-tax-basics.md) | W-8BEN vs W-8BEN-E vs W-9, what they do and don't do, EU VAT reverse charge |
| [HIPAA and health data](legal/hipaa-and-health-data.md) | When a BAA is needed, which vendors sign one and on which plans, why to keep PHI out of MVP tooling |
| [Greece](legal/greece.md) | Legal forms, myDATA and mandatory B2B e-invoicing, VAT 24% and the €10,000 exemption, 20% withholding, late payment, e-signatures, GDPR Law 4624/2019 |
| [EU](legal/eu.md) | Reverse charge and ViDA, Late Payment Directive, eIDAS signature levels, Art. 30 and DPO criteria, AI Act Art. 50, Data Act switching, consumer withdrawal, accessibility |
| [US](legal/us.md) | Work for hire vs assignment, W-9/W-8 and 1099-NEC, SaaS sales tax, ESIGN, CCPA service-provider contracts, FTC, COPPA, TCPA, ADA |
| [Solo vs SMB](legal/solo-vs-smb.md) | What a solo builder needs on day one vs an SMB with staff and contractors |

Templates: [`msa-template.md`](../templates/msa-template.md), [`sow-template.md`](../templates/sow-template.md), [`dpa-template.md`](../templates/dpa-template.md), [`subprocessor-list-template.md`](../templates/subprocessor-list-template.md), [`client-onboarding-legal-checklist.md`](../templates/client-onboarding-legal-checklist.md), and the existing [`dpa-checklist.md`](../templates/dpa-checklist.md).

## Decisions that matter more than wording

1. **Who owns the accounts.** The client owns production accounts from day one and invites you ([chapter 28](28-team-secrets-and-access.md#agency-or-freelancer-building-for-clients)). Write it into the MSA. It decides who is the controller of what, who pays the vendor bills, who can cut you off, and how handover works.
2. **Controller or processor.** If you process personal data on the client's instructions, you are their processor and need a DPA. If you decide why and how data is processed (your own SaaS analytics, your own marketing), you are a controller for that part. GDPR Art. 28(10) says a processor that starts deciding purposes and means becomes a controller for that processing.
3. **What "done" means.** A written acceptance test with a fixed review period ends most arguments and most chargebacks before they start ([SOW](legal/sow-and-change-requests.md)).
4. **How much you can lose.** A liability cap tied to fees, with the carve-outs the law requires, is the single most important protection in a small services contract ([MSA](legal/msa.md#11-limitation-of-liability)).
5. **Where disputes go.** Choose a governing law and courts you can actually reach. With consumers, their mandatory local protections apply anyway ([chapter 17](17-privacy-policy-and-terms.md)).
6. **Whether a tool's licence lets you do what you sell.** Some "self-hostable" tools forbid hosting them as a service for others. n8n's Sustainable Use License, for example, allows you to build and maintain workflows for clients but not to host n8n as a service for them; the clean set-up is an instance in the client's own account ([chapter 20](20-automation-platforms.md#the-licence-what-you-may-sell)).

## Lessons from real first drafts

These come from reviewing contract drafts written by builders for their first clients (all details removed). Each is an easy mistake and each has a fix.

- **The DPA restates Art. 28 and stops.** The EDPB says a processor contract should not merely repeat the Regulation; it should say *how* each obligation is met ([EDPB Guidelines 07/2020](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-072020-concepts-controller-and-processor-gdpr_en)). Fix: an annex per service with the actual data, systems, retention and security measures.
- **Sub-processors are listed with a link to their terms of service, not their DPA.** Terms of service rarely say anything about processing or transfers. Fix: link each vendor's DPA and state the transfer mechanism ([sub-processors and transfers](legal/subprocessors-and-transfers.md)).
- **Security measures describe the vendors' certifications, not your own controls.** "Vendor X is ISO 27001 certified" says nothing about who has admin access to your client's instance. Fix: the TOMs annex lists your controls (MFA, access register, secret handling, logging, deletion), then the vendors'.
- **Breach notice "within 24 hours of confirmation".** Confirmation can take days. Art. 33 runs from awareness. Fix: "without undue delay and in any event within [24/48] hours of becoming aware".
- **"The client agrees not to file a chargeback."** It records intent, but the card issuer decides disputes and your contract is only evidence for it ([Stripe: how disputes work](https://docs.stripe.com/disputes/how-disputes-work)). Fix: keep the clause if you like, but rely on acceptance records and delivery evidence.
- **Liability cap with no exceptions, or exceptions the law doesn't require.** Some legal systems void any advance exclusion for intent or gross negligence (Greek Civil Code Art. 332, for example, and its second paragraph also catches clauses in terms that weren't individually negotiated). Fix: carve out what the governing law requires and say "to the extent permitted by law".
- **A tax form mismatch.** The MSA offered a form for entities while the provider was an individual. Fix: individuals and sole proprietors use W-8BEN; entities use W-8BEN-E ([tax basics](legal/international-clients-tax-basics.md)).
- **"100% HIPAA compliant" in an SOP.** No workflow is compliant by itself; compliance depends on BAAs with every vendor in the chain, the covered entity's own safeguards, and how people behave. Fix: say what safeguards exist and which BAAs are in place ([health data](legal/hipaa-and-health-data.md)).
- **One-sided automatic acceptance.** "Starting the maintenance phase is conclusive acceptance of the build" may be read against you if the client never had a real chance to test. Fix: a review period with a written notice that starts it, and deemed acceptance only after it ends without a written defect report.

## AI-specific clauses

If you build chatbots, voice agents or other AI features for clients, add these to the SOW or DPA annex:

- **Disclosure that people are talking to an AI.** From 2 August 2026 the EU AI Act (Regulation (EU) 2024/1689, Art. 50(1)) requires AI systems intended to interact directly with people to be designed so they are informed of it, unless that is obvious. Say who configures the disclosure (usually you) and who decides the wording (the client).
- **Outbound AI calls in the US.** The FCC ruled in February 2024 (FCC 24-17) that AI-generated voices are "artificial" voices under the TCPA, so the robocall consent rules apply ([FCC](https://www.fcc.gov/document/fcc-makes-ai-generated-voices-robocalls-illegal)). The client, as caller, owns consent; the contract should say so, and you should still refuse to build a dialer without a consent record.
- **Model providers as sub-processors,** with their retention terms ([chapter 09, section 6](09-ai-features.md#6-provider-retention-and-training)).
- **Human approval** for anything the AI sends or changes ([chapter 09, section 9](09-ai-features.md#9-human-approval)), written as a deliverable, not a promise.
- **No warranty of model output accuracy,** paired with the controls that make errors catchable.

## Process

- **Sign before work starts:** MSA, SOW and (if any personal data) DPA, then the first payment. Electronic signatures are valid for most commercial contracts: the EU eIDAS Regulation Art. 25(1) says an electronic signature can't be denied legal effect just because it is electronic, and the US ESIGN Act (15 U.S.C. 7001) says the same for US commerce. Keep the signed PDFs and the signing audit trail.
- **Sign in the name you invoice under.** If you are a sole proprietor, the contracting party is you, the individual, even if you use a trading name. If you plan to register a business later, say in the MSA who the contracting party is now and that invoices will carry the registered details later; ask a lawyer whether your jurisdiction needs an assignment if you later move the contract to a company.
- **Keep a register per client:** signed versions, SOWs, change orders, acceptance emails, the sub-processor list version the client approved, and when you notified changes. It is your evidence in a dispute and your audit trail for the DPA.
- **Review at every new service:** a new automation, a new AI provider or a new data type means a new DPA annex and probably a sub-processor notice.

## Checklist

- [ ] MSA, SOW and DPA signed before work starts; signed copies and audit trail stored
- [ ] Client owns the production accounts; the MSA says so
- [ ] Acceptance test, review period and written notice defined in each SOW
- [ ] Liability cap tied to fees, with the carve-outs the governing law requires
- [ ] IP: assignment on payment, licence-back of your pre-existing tools, in writing
- [ ] DPA covers every Art. 28(3) item, with an annex per service saying how
- [ ] Sub-processor list with each vendor's DPA link, location and transfer mechanism
- [ ] Breach notice deadline counted from awareness
- [ ] Refund policy, recognisable statement descriptor, delivery evidence kept
- [ ] Correct tax form for your status; VAT treatment on each invoice checked with an accountant
- [ ] No health data unless every vendor in the chain has signed a BAA
- [ ] AI disclosure and approval steps written into the deliverables

## Sources

GDPR, Regulation (EU) 2016/679, Arts. 28, 30, 32 to 34, 44 to 46, 82, 83 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj)) · [EDPB Guidelines 07/2020 on controller and processor](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-072020-concepts-controller-and-processor-gdpr_en) · [EDPB Opinion 22/2024](https://www.edpb.europa.eu/our-work-tools/our-documents/opinion-board-art-64/opinion-222024-certain-obligations-following_en) · eIDAS Regulation (EU) 910/2014 Art. 25 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2014/910/oj)) · ESIGN Act, 15 U.S.C. 7001 · AI Act, Regulation (EU) 2024/1689, Art. 50 · [FCC 24-17](https://www.fcc.gov/document/fcc-makes-ai-generated-voices-robocalls-illegal) · Greek Civil Code Art. 332 · [n8n Sustainable Use License FAQ](https://docs.n8n.io/n8n-community-license/community-license/license-faq) · further sources on each page in [`docs/legal/`](legal/README.md).

---

[← Team secrets and access](28-team-secrets-and-access.md) · [Contents](../README.md#contents) · [Performance and caching →](30-performance-and-caching.md)
