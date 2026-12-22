# Data Processing Agreement · [Client] (controller) and [Provider] (processor)

> **Template, not legal advice.** Written fresh for this playbook, structured on GDPR Art. 28(3). Fill every `[PLACEHOLDER]`, add one Annex 1 per service, and remove the *Drafting notes*. Have a lawyer review it, especially for transfers. Background: [`docs/legal/dpa.md`](../docs/legal/dpa.md); review checklist: [`dpa-checklist.md`](dpa-checklist.md). If you prefer the Commission's own Art. 28 clauses, Decision (EU) 2021/915 provides them.

**Effective date:** [DATE]

**Controller:** [CLIENT LEGAL NAME, ADDRESS] ("Controller")

**Processor:** [PROVIDER LEGAL NAME, ADDRESS] ("Processor")

This DPA forms part of the Master Services Agreement dated [DATE] (the "MSA"). If this DPA and the MSA or an SOW conflict on the processing of personal data, this DPA prevails.

## 1. Definitions

"GDPR" means Regulation (EU) 2016/679 and, where it applies, the UK GDPR. "Personal data", "processing", "controller", "processor", "data subject", "personal data breach" and "supervisory authority" have the meanings in the GDPR. "Sub-processor" means a processor engaged by Processor to process personal data for Controller.

## 2. Scope

2.1 Processor processes personal data on behalf of Controller only to provide the services in the MSA and SOWs.

2.2 Annex 1 (one per service) sets out the subject matter, duration, nature and purpose of the processing, the types of personal data and the categories of data subjects.

2.3 Controller is responsible for the lawfulness of the processing it instructs, including the lawful basis, notices to data subjects and any consents.

## 3. Processor obligations

Processor will:

3.1 **Instructions** (Art. 28(3)(a)). Process personal data only on Controller's documented instructions, including on transfers to third countries, unless EU or member-state law requires otherwise; in that case Processor informs Controller before processing unless that law forbids it. The MSA, SOWs, this DPA and Controller's written instructions through [CHANNEL] are the instructions. Processor will **immediately inform Controller if, in its opinion, an instruction infringes** the GDPR or other data protection law.

3.2 **Confidentiality** (Art. 28(3)(b)). Ensure everyone authorised to process the personal data is bound by confidentiality.

3.3 **Security** (Art. 28(3)(c), Art. 32). Implement at least the measures in Annex 2 and keep them appropriate to the risk. Processor may update them if the overall level of protection does not decrease.

3.4 **Sub-processors** (Art. 28(3)(d)). Follow section 4.

3.5 **Data subject requests** (Art. 28(3)(e)). Forward any request received directly to Controller within [3] working days without answering it unless authorised, and help Controller respond, by the measures described in Annex 1 (for example export and deletion paths in each system).

3.6 **Assistance** (Art. 28(3)(f)). Help Controller meet its obligations under Arts. 32 to 36 (security, breach notification, data protection impact assessments, prior consultation), taking into account the nature of processing and the information available to Processor.

3.7 **Breaches.** Notify Controller of a personal data breach affecting Controller's data **without undue delay and in any case within [24 / 48] hours of becoming aware of it**, at [CONTROLLER CONTACT]. The notice describes, as far as known: the nature of the breach, categories and approximate numbers of data subjects and records, likely consequences, measures taken or proposed, and a contact. Information not yet available follows in phases without undue delay. Processor will not notify authorities or data subjects on Controller's behalf unless instructed or required by law.

*Drafting note: Art. 33(2) says "without undue delay" for processors; the hours are your commitment so Controller can meet its 72 hours under Art. 33(1). Count from awareness, not from confirmation.*

3.8 **End of processing** (Art. 28(3)(g)). At the end of the services, at Controller's choice, delete or return all personal data and delete existing copies, unless EU or member-state law requires storage. Deletion covers every location in Annex 1, including execution logs, local working copies and provider-side stored files; data in routine backups is deleted when the backups expire on their normal cycle of [N] days. Processor confirms deletion in writing on request.

3.9 **Compliance information and audits** (Art. 28(3)(h)). Make available the information necessary to demonstrate compliance with Art. 28, and allow for and contribute to audits, including inspections, by Controller or an auditor it mandates, as follows: Processor first answers reasonable written questions and provides documentation; if that is insufficient, an audit may take place on [30] days' notice, during business hours, no more than once in 12 months unless following a breach or at a supervisory authority's request, by an auditor bound by confidentiality. Each party bears its own costs, except that Processor's time beyond [N] hours per audit is charged at the rates in the MSA.

3.10 **Records.** Keep a record of processing activities carried out for Controller as required by Art. 30(2).

## 4. Sub-processors

4.1 Controller gives a general written authorisation for Processor to engage the sub-processors listed in Annex 3.

4.2 Processor will notify Controller at least [14 / 30] days before adding or replacing a sub-processor, by [EMAIL / UPDATE TO THE LIST AT URL]. Controller may object on reasonable data protection grounds within that period. The parties will discuss in good faith; if no alternative is found, Controller may terminate the affected service without penalty.

4.3 Processor imposes on each sub-processor, by written contract, data protection obligations that are the same in substance as those in this DPA, in particular sufficient guarantees on security. Processor remains fully liable to Controller for each sub-processor's performance of those obligations.

4.4 Vendors with which **Controller** holds the contract directly (listed separately in Annex 3) are Controller's own processors. Processor configures them on Controller's instructions but is not responsible for their terms.

## 5. International transfers

5.1 Processor transfers personal data outside the EEA [and the UK] only with a valid mechanism under Chapter V GDPR (an adequacy decision, including the EU-US Data Privacy Framework for certified recipients, or standard contractual clauses), as listed per sub-processor in Annex 3.

5.2 [If Processor is outside the EEA: the standard contractual clauses in Commission Implementing Decision (EU) 2021/914, Module Two (controller to processor), are incorporated by reference, with the options in Annex 4. For UK data, the ICO International Data Transfer Addendum applies alongside them.]

5.3 If a transfer mechanism ceases to be valid, Processor informs Controller without undue delay and moves to another mechanism or stops the transfer.

## 6. Liability and term

6.1 Liability under this DPA is subject to the limitations in the MSA, except where the law does not allow it.

6.2 This DPA lasts as long as Processor processes personal data for Controller. Sections 3.8 and 3.9 survive until deletion or return is complete.

## 7. Governing law

The law and courts in the MSA apply, unless the standard contractual clauses require otherwise.

| Controller | Processor |
|---|---|
| Name and signature: | Name and signature: |
| Date: | Date: |

---

## Annex 1: Details of processing · [SERVICE NAME] (one per service)

| Item | Details |
|---|---|
| Subject matter | [e.g. Operating a support chatbot on Controller's website] |
| Duration | [Term of SOW [N], plus the retention periods below] |
| Nature and purpose | [What Processor does: builds, configures and maintains workflows that receive chat messages, retrieve answers from Controller's documents, and forward unresolved questions to Controller's staff] |
| Types of personal data | [Be specific: name and email if given, message text, IP address in logs, timestamps] |
| Special categories | [None expected; users are told not to share them / list them and the extra measures] |
| Data subjects | [Visitors to Controller's website who use the chat] |
| Systems where data is stored | [Controller's database (region), automation platform execution logs, email inbox, AI provider (transient)] |
| Retention per system | [Database: [N] days; execution logs: pruned after [N] days; AI provider: per its terms, [N] days] |
| Data subject requests | [How export and deletion work in each system] |
| Controller responsibilities for this service | [Lawful basis: [BASIS]; privacy notice updated; AI disclosure wording approved; consent for [recording / marketing] where required] |

## Annex 2: Technical and organisational measures

*Drafting note: list your own controls first; vendors' certifications come after. See chapter 28 and the DPA page for headings.*

| Area | Measures |
|---|---|
| Access control | [Individual accounts; MFA on all admin accounts; access register per client; access removed within [1] hour of offboarding] |
| Secrets | [Stored in [PASSWORD MANAGER / PLATFORM SECRET STORE]; never in code or exported workflows; rotated at handover] |
| Encryption | [TLS in transit; providers' encryption at rest; [additional]] |
| Isolation | [Separate project / instance per client; tenant isolation tests where shared] |
| Logging and retention | [What is logged, redaction, retention periods] |
| Backups | [Schedule, encryption, last restore test date] |
| Development | [No production personal data on local machines; synthetic test data; any debug copy deleted within [N] days] |
| Incident response | [Contact, notice deadline as in 3.7, incident runbook] |
| Vendors | [Each sub-processor's relevant certification and data processing terms, linked] |

## Annex 3: Sub-processors

Use [`subprocessor-list-template.md`](subprocessor-list-template.md). Two sections: (A) sub-processors engaged by Processor; (B) processors contracted directly by Controller and configured by Processor.

## Annex 4: Transfer clauses (if applicable)

[SCC module, docking clause, governing law and courts for the SCCs, supervisory authority, UK Addendum tables.]
