# Sub-processors and international transfers

> **Not legal advice.** Checked in December 2026 against the GDPR, the European Commission's SCC pages, the ICO and the Data Privacy Framework programme. Transfer law moves; re-check before relying on any status below. Template: [`templates/subprocessor-list-template.md`](../../templates/subprocessor-list-template.md).

## The sub-processor list

A sub-processor is any processor **you** engage to process the client's personal data: your hosting, your automation platform, your AI provider, your email sender, your error tracker. GDPR Art. 28(2) needs the controller's written authorisation (specific or general) and, with a general one, notice of changes and a chance to object. Art. 28(4) makes you fully liable to the controller for each sub-processor. The EDPB ([Opinion 22/2024](https://www.edpb.europa.eu/our-work-tools/our-documents/opinion-board-art-64/opinion-222024-certain-obligations-following_en)) expects controllers to know the identity of every processor down the chain.

For each entry, record:

| Field | Why |
|---|---|
| Vendor legal entity | The contracting entity, not the brand |
| Service and purpose | "LLM inference for the support chatbot" |
| Data categories | What actually reaches it |
| Processing location and where support staff can access from | Decides whether it's a transfer |
| Transfer mechanism | Adequacy, DPF certification, SCCs module, UK IDTA or Addendum |
| Link to the vendor's DPA | Not its terms of service |
| Who holds the contract | You (your sub-processor) or the client (the client's processor) |
| Retention at the vendor | For the privacy policy and deletion promises |
| Date added | For the change history |

**Who holds the contract matters.** In the common agency set-up, the client owns the accounts with the AI provider, the database host and the automation platform. Those vendors are then the client's processors under the client's own agreements with them; you configure them on the client's instructions. List them anyway, in a separate section, so the client's record of processing is complete, but don't promise to "flow down" obligations to a vendor you have no contract with.

## Change notices

1. Publish the list (a page or a shared document with a version and date) and offer email notification.
2. Give notice before a new sub-processor starts processing: 14 to 30 days is common in SaaS DPAs.
3. The controller may object on reasonable data protection grounds. Say what happens: you try to find an alternative; if you can't, the controller may terminate the affected service without penalty.
4. In an emergency replacement (a vendor fails), notify as soon as possible and explain.

## International transfers

GDPR Chapter V (Arts. 44 to 49) restricts transfers of personal data outside the EEA. Pick a mechanism per destination:

### Adequacy

The Commission has found some countries adequate (including the UK, Switzerland, Japan, Canada for commercial organisations, and others; the [list is on the Commission's site](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en)). Transfers there need no extra mechanism.

### EU-US Data Privacy Framework (DPF)

- Adequacy decision (EU) 2023/1795, adopted **10 July 2023**. It covers **only US organisations certified** under the DPF; check the [DPF list](https://www.dataprivacyframework.gov/list) for the exact entity and that its certification covers the data type (HR or non-HR).
- The General Court dismissed a challenge (Case T-553/23, *Latombe v Commission*) on **3 September 2025**. An appeal to the Court of Justice (C-703/25 P) was lodged on 31 October 2025 and was pending in December 2026, so the decision stays in force but could still fall, as its predecessors did. Many vendors offer SCCs in their DPA as a fallback; keep both where you can.
- UK and Swiss equivalents: the UK Extension to the DPF (the "UK-US data bridge") applies from 12 October 2023; the Swiss-US DPF from 15 September 2024.

### Standard Contractual Clauses (SCCs), Decision (EU) 2021/914

Adopted 4 June 2021; the old clauses could no longer be relied on after 27 December 2022 ([Commission Q&A](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/new-standard-contractual-clauses-questions-and-answers-overview_en)). Four modules:

| Module | Exporter to importer | Typical case |
|---|---|---|
| 1 | Controller to controller | Sharing a customer list with a partner abroad |
| 2 | Controller to processor | An EU client using a US SaaS directly |
| 3 | Processor to processor | **You** (EU processor) using a US sub-processor for the client's data |
| 4 | Processor to controller | An EU processor sending data back to a non-EU client |

Notes:

- SCCs require a **transfer impact assessment** of the destination's laws and practices (Clause 14). The EDPB's Recommendations 01/2020 describe how.
- The Commission's Q&A says these SCCs **do not fit importers whose processing is already subject to the GDPR under Art. 3(2)** (for example a non-EU SaaS that targets EU users). The Commission has said it is preparing an additional set of SCCs for that case; as of December 2026 none had been adopted. Until then, ask a lawyer how to paper that case.
- Decision (EU) **2021/915** is a different thing: standard clauses for the Art. 28 controller-processor contract *inside* the EU. You can use them as your DPA body; they are not a transfer tool.

### UK transfers

The UK has its own rules. The ICO's **International Data Transfer Agreement (IDTA)** and the **International Data Transfer Addendum** to the EU SCCs came into force on 21 March 2022; old EU SCCs stopped being usable for UK transfers after 21 March 2024 ([ICO guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/)). The Data (Use and Access) Act 2025 changed the UK test for transfers to "not materially lower" protection, with most transfer provisions in force from 5 February 2026; the IDTA and the Addendum remain valid. Use the Addendum alongside your EU SCCs when UK data is involved.

### Switzerland

Switzerland's FADP recognises the EU SCCs with Swiss adaptations; the Swiss-US DPF covers certified US companies. See [privacy laws beyond GDPR](../privacy-jurisdictions.md).

## What to write in the DPA

- You transfer only with a valid mechanism, listed per sub-processor in the annex.
- The controller authorises the transfers listed; new ones follow the change-notice process.
- Where SCCs apply between you and the controller (for example, you are outside the EEA), they are incorporated by reference with the right module, docking and governing-law options filled in.
- If a mechanism is invalidated, you will tell the controller and move to another mechanism or stop the transfer.

## Practical shortcuts

- **Prefer EU regions** when the vendor offers them (database, hosting, automation platform, AI inference where available). It doesn't remove US access questions for US-owned vendors, but it reduces what needs papering ([privacy-by-default providers](../privacy-by-default-providers.md)).
- **Send less.** Pseudonymise before the AI call ([chapter 09, section 5](../09-ai-features.md#5-personal-data-sent-to-the-provider)).
- **Keep vendors' DPAs on file** with the version date you relied on.

## Sources

GDPR Arts. 28, 44 to 49 · [Commission SCC Q&A](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/new-standard-contractual-clauses-questions-and-answers-overview_en) · Implementing Decisions (EU) 2021/914 and 2021/915 · Implementing Decision (EU) 2023/1795 · [Data Privacy Framework list](https://www.dataprivacyframework.gov/list) · [OJ notice of appeal C-703/25 P](https://eur-lex.europa.eu/eli/C/2025/6610/oj/eng) · [EDPB Opinion 22/2024](https://www.edpb.europa.eu/our-work-tools/our-documents/opinion-board-art-64/opinion-222024-certain-obligations-following_en) · [ICO international transfers](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/)

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
