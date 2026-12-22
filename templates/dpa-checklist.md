# Data processing agreement (DPA) checklist

Use this when you process personal data **on behalf of** a client (you build or run their chatbot, voice agent, CRM automation, newsletter). GDPR Art. 28(3) says the contract must contain each item below. It's a checklist for reviewing or drafting a DPA, not legal advice; have a lawyer review the final text for anything high-risk.

## Parties and scope (Art. 28(3), first paragraph)

- [ ] Controller (client) and processor (you) named with full legal names
- [ ] Linked to the main services agreement / statement of work
- [ ] **Annex 1, per service**: subject matter, duration, nature and purpose, types of personal data (e.g. name, phone, call recording, transcript), categories of data subjects (e.g. the client's callers or website visitors)

## The eight mandatory clauses (Art. 28(3)(a)–(h))

- [ ] (a) Process only on the controller's **documented instructions**, including on international transfers
- [ ] (b) Everyone with access is bound by **confidentiality**
- [ ] (c) **Security measures** under Art. 32 (list them in an annex: encryption in transit and at rest, access control, MFA, backups, logging, deletion)
- [ ] (d) **Sub-processors** only with the controller's authorisation (general or specific), notice of changes with a right to object, and the same obligations flowed down
- [ ] (e) Help the controller answer **data subject requests** (access, erasure, etc.)
- [ ] (f) Help with Arts. 32–36: security, **breach notification**, DPIAs, prior consultation
- [ ] (g) **Delete or return** all personal data at the end of the service, at the controller's choice
- [ ] (h) Make available the information needed to demonstrate compliance, and allow **audits**
- [ ] The processor **immediately informs** the controller if, in its opinion, an instruction infringes data protection law (the sentence after (h))
- [ ] Each clause says **how** it is met, not just that it applies (EDPB Guidelines 07/2020): annexes per service, TOMs, sub-processors
- [ ] In writing, electronic form allowed (Art. 28(9)); the processor gave sufficient guarantees before signing (Art. 28(1))

## Clauses that save arguments later

- [ ] Breach notice deadline in hours, counted from **awareness**, not confirmation (e.g. "without undue delay and within 48 hours of becoming aware"), so the client can meet its own 72-hour deadline (Art. 33)
- [ ] **Sub-processor list** in an annex: hosting, automation platform, AI provider, voice/telephony, email, spreadsheets; with location, transfer mechanism and a link to each vendor's **DPA** (not its terms of service) ([template](subprocessor-list-template.md))
- [ ] Vendors the client contracts with directly are listed separately as the client's own processors
- [ ] **International transfers**: EU–US Data Privacy Framework certification or the Standard Contractual Clauses (2021/914) for each non-EEA sub-processor
- [ ] Retention per data type (call recordings, transcripts, logs) and how deletion is proved, including automation execution logs, local debug copies and AI provider files
- [ ] Liability and costs of audits, referenced to the main agreement
- [ ] Governing law and which document prevails if they conflict

## Reference

GDPR Arts. 28, 33 · EDPB Guidelines 07/2020 on controller and processor · EDPB Opinion 22/2024 · Commission Implementing Decision (EU) 2021/915 (Art. 28 clauses between controllers and processors) and 2021/914 (SCCs for transfers) · Full walkthrough: [`docs/legal/dpa.md`](../docs/legal/dpa.md) · Fill-in template: [`dpa-template.md`](dpa-template.md)
