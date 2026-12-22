# Data processing agreement (DPA)

> **Not legal advice.** GDPR Art. 28 as of December 2026, checked against the Regulation on [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj) and EDPB guidance. Template: [`templates/dpa-template.md`](../../templates/dpa-template.md); review checklist: [`templates/dpa-checklist.md`](../../templates/dpa-checklist.md).

When you process personal data **on behalf of** a client (you build or run their chatbot, voice agent, CRM automation, newsletter, or host their SaaS data), the client is the **controller** and you are the **processor**. GDPR Art. 28(3) requires a contract or other legal act with specific content. Art. 28(9) says it must be in writing, which includes electronic form. Missing processor contracts fall in the lower fine tier of Art. 83(4) (up to €10M or 2% of worldwide turnover), for both sides.

The EDPB's [Guidelines 07/2020](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-072020-concepts-controller-and-processor-gdpr_en) add an important point: the contract should not merely restate the Article; it should say **how** each obligation will be met. That is what the annexes are for.

## Before the contract: Art. 28(1)

The controller may only use processors that give **sufficient guarantees** of appropriate technical and organisational measures. In practice, the client may ask for your security measures, a questionnaire or evidence. Have your TOMs annex ready ([chapter 28](../28-team-secrets-and-access.md) gives you most of it).

## The mandatory content, clause by clause

Art. 28(3) first requires the contract to set out the **subject matter and duration, the nature and purpose of the processing, the type of personal data, the categories of data subjects, and the obligations and rights of the controller**. Then it lists what the processor must do:

| Art. 28(3) | The processor must | How to make it concrete |
|---|---|---|
| (a) | Process only on the controller's **documented instructions**, including on transfers to third countries, unless EU or member-state law requires otherwise (then tell the controller first, unless that law forbids it) | The MSA, SOW and the annex are the instructions. New purposes or tools need a change order |
| (b) | Ensure people authorised to process the data are bound by **confidentiality** | Contractors sign confidentiality terms; access register per client |
| (c) | Take the **security measures** required by Art. 32 | A TOMs annex listing your controls and the vendors' |
| (d) | Respect the conditions for engaging **sub-processors** in Art. 28(2) and (4) | Sub-processor list, change notice, flow-down ([details](subprocessors-and-transfers.md)) |
| (e) | **Assist** the controller, by appropriate measures and as far as possible, with **data subject requests** | Say how: a deletion path in every system, an export, a response time to forward requests |
| (f) | Assist with **Arts. 32 to 36**: security, breach notification to the authority and to people, DPIAs, prior consultation | Breach notice deadline in hours; share what you know for a DPIA |
| (g) | At the end, **delete or return** all personal data at the controller's choice, and delete copies unless law requires storage | List every place data lives: database, automation execution logs, backups, local dev copies, AI provider files. Say how deletion is confirmed |
| (h) | Make available the **information needed to demonstrate compliance**, and allow and contribute to **audits**, including inspections | Documentation first, audits on notice ([below](#audits)) |

And the sentence after (h): the processor must **immediately inform the controller if, in its opinion, an instruction infringes** the GDPR or other EU or member-state data protection law. Put it in.

## Sub-processors: Art. 28(2) and (4)

- You may not engage another processor without the controller's **prior specific or general written authorisation**. With a general authorisation you must **inform the controller of intended changes** (additions or replacements) and give them the **opportunity to object** (Art. 28(2)).
- Each sub-processor must be bound by **the same data protection obligations** by contract, in particular sufficient guarantees on security. If a sub-processor fails, **you remain fully liable to the controller** for its performance (Art. 28(4)).
- The EDPB's [Opinion 22/2024](https://www.edpb.europa.eu/our-work-tools/our-documents/opinion-board-art-64/opinion-222024-certain-obligations-following_en) says controllers should have the identity of all processors and sub-processors down the chain available at all times. So keep a real list, not "our vendors".

Details, the notice process and transfers: [sub-processors and transfers](subprocessors-and-transfers.md).

## Breach notification timelines

| Who | Must notify | When | Source |
|---|---|---|---|
| Processor | The controller | **Without undue delay** after becoming aware | Art. 33(2) |
| Controller | The supervisory authority, unless the breach is unlikely to result in a risk | Without undue delay and, where feasible, **within 72 hours** of becoming aware; later notices must give reasons for the delay | Art. 33(1) |
| Controller | The people affected | Without undue delay, when the breach is likely to result in a **high risk** | Art. 34 |

The law gives the processor no fixed number of hours, which is why a DPA should: "without undue delay and in any event within 24 (or 48) hours of becoming aware", so the controller can meet its 72 hours. Count from **awareness**, not from "confirmation"; a confirmation step can eat the controller's whole window. Say what the notice will contain (Art. 33(3): nature, categories and approximate numbers, likely consequences, measures taken, a contact) and that it can arrive in phases. Your incident plan: [`templates/INCIDENT-RESPONSE.md`](../../templates/INCIDENT-RESPONSE.md), [chapter 13](../13-monitoring-and-incidents.md).

## The TOMs annex

Write your own controls first, then the vendors'. A list that only says "vendor X is ISO 27001 certified" doesn't describe who has admin access to the client's systems. Useful headings:

- **Access control:** individual accounts, MFA on every admin account, least privilege, an access register, offboarding within the hour ([chapter 28](../28-team-secrets-and-access.md)).
- **Secrets:** stored in a secret store or the platform's credential store, never in code or exported workflows; rotation on handover ([chapter 06](../06-secrets-and-keys.md), [chapter 20](../20-automation-platforms.md)).
- **Encryption:** in transit (TLS) and at rest (provider defaults, plus what you add).
- **Isolation:** one instance or project per client where possible; tenant isolation tested where shared ([chapter 15](../15-supabase.md), [chapter 09](../09-ai-features.md#3-retrieval-rag-and-tenant-isolation)).
- **Logging and retention:** what is logged, redaction, how long execution logs and transcripts are kept ([chapter 13](../13-monitoring-and-incidents.md)).
- **Backups and restore:** schedule, encryption, the last restore test ([chapter 11](../11-backups.md)).
- **Development:** no production personal data on laptops; test data instead; if a debug copy is unavoidable, its deletion date.
- **Incident response:** who to call, the notice deadline.
- **Vendors:** each sub-processor's certifications and data processing terms, linked.

## Audits

Art. 28(3)(h) gives the controller a right to audits, including inspections, by itself or an auditor it mandates. A workable clause:

1. You answer reasonable written questions and share your documentation (TOMs, policies, sub-processor list, certifications if any, pen test summaries) first.
2. If that isn't enough, an audit on reasonable notice (for example 30 days), during business hours, once a year unless there was a breach or a regulator asks, with the auditor bound by confidentiality.
3. Costs: the controller pays for its auditor; say who pays for your time beyond a set number of hours.

Don't write a clause that makes audits impossible; that undermines the Article.

## End of the contract

At the controller's choice, delete or return. Make the list of places concrete, because personal data spreads:

- the primary database and file storage;
- automation platform execution logs and binary data (these keep full payloads by default: [chapter 20](../20-automation-platforms.md));
- spreadsheets and CRMs you wrote to;
- AI provider stored files, assistants, vector stores, fine-tunes;
- logs and error trackers;
- backups (deleted on their normal expiry, and say the expiry);
- your own laptop, downloads and debug exports.

Confirm in writing what was deleted and when. If the data lives in the client's own accounts (the usual set-up), your obligation is mostly to remove your access and delete your local copies.

## The annex per service

Each service (chatbot, voice agent, CV screening, invoice extraction, email triage, meeting notes) processes different data. Keep one DPA body and **one Annex 1 per service**, each stating:

- subject matter, duration, nature and purpose;
- types of personal data (be specific: "call audio, transcript, caller phone number");
- categories of data subjects ("callers to the client's support line");
- special categories, if any (health data in a clinic's calls, for example), and the extra measures;
- systems and sub-processors involved, with location and transfer mechanism;
- retention per system;
- the client's responsibilities that matter for this service: the lawful basis, notices to people, consent where needed (recording, AI disclosure, marketing calls).

The controller decides the lawful basis; the processor can't make it lawful for them. It is still worth writing down which basis the client relies on, so nobody discovers later that a feature needed consent nobody collected.

## Common mistakes

- Restating Art. 28 with no annexes.
- Linking vendors' terms of service instead of their DPAs.
- No processor-side breach deadline, or one counted from confirmation.
- "The processor does not store data" when execution logs, debug copies or AI provider files do.
- Listing vendors the client signs with directly as your sub-processors (or the reverse). If the client holds the account and the contract with a vendor, that vendor is the client's processor, not yours; say which is which.
- One DPA for every service, so the data types are either missing or wildly over-broad.

## Sources

GDPR Arts. 4, 28, 30(2), 32 to 36, 82, 83 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj); readable copy at [gdpr-info.eu](https://gdpr-info.eu/art-28-gdpr/)) · [EDPB Guidelines 07/2020 on controller and processor, v2.0](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-072020-concepts-controller-and-processor-gdpr_en) · [EDPB Opinion 22/2024](https://www.edpb.europa.eu/our-work-tools/our-documents/opinion-board-art-64/opinion-222024-certain-obligations-following_en) · Commission Implementing Decision (EU) 2021/915 (standard contractual clauses between controllers and processors under Art. 28(7))

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
