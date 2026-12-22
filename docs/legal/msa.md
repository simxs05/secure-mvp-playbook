# Master Services Agreement (MSA)

> **Not legal advice.** A map of what a services agreement for a freelancer, small studio or builder usually covers, and where first drafts go wrong. Have a lawyer in your governing-law country review yours. Template: [`templates/msa-template.md`](../../templates/msa-template.md).

An MSA holds the terms that stay the same across projects with one client: payment, IP, confidentiality, liability, termination, governing law. Each project then gets a short **SOW** with scope, price and acceptance ([SOW and change requests](sow-and-change-requests.md)). Personal data goes in a separate **DPA** ([DPA](dpa.md)). The MSA says which document wins in a conflict; the usual order is DPA for data protection matters, then the SOW for that project's commercial details, then the MSA.

## The clauses, in order

### 1. Parties and background
Full legal names and addresses. If you are a sole proprietor, the party is you as an individual (your trading name can appear as "trading as"). Two lines of background on what kind of services you provide help a court or a card-dispute reviewer understand the deal.

### 2. Structure: MSA plus SOWs
Each SOW, once signed by both, is part of the MSA. State the order of precedence. Say that work outside a signed SOW needs a signed change order.

### 3. Services and standard of care
"Professional and workmanlike manner" or "with reasonable skill and care" is the usual promise. Avoid promising results you don't control (revenue, rankings, uptime of third-party platforms).

### 4. Client responsibilities
Access, timely feedback, content, decisions, and **the accounts**: the client creates, owns and pays for the production accounts (hosting, database, automation platform, AI provider, email, domain) and invites you ([chapter 28](../28-team-secrets-and-access.md#agency-or-freelancer-building-for-clients)). Say how credentials are shared (invites first; a shared vault when a login can't be personal; never by email) and that delays caused by missing access move deadlines.

### 5. Fees, invoicing and late payment
- What is invoiced when (setup on signing, retainers monthly in advance, milestones on acceptance), the currency, and the payment term.
- **Late payment in the EU:** the Late Payment Directive 2011/7/EU caps B2B payment terms at 60 calendar days unless expressly agreed otherwise and not grossly unfair to the creditor (Art. 3(5)), sets statutory interest at the central bank reference rate plus at least 8 percentage points (Art. 2(6)), and gives a minimum fixed €40 for recovery costs (Art. 6). Your national law implements it; referring to "statutory interest for commercial transactions" works without stating a number. (A 2023 proposal to replace the Directive with a Regulation was listed for withdrawal in the Commission's 2027 work programme; the Directive remains the law.)
- **Suspension:** the right to pause work after written notice when an invoice is overdue by a stated number of days. Make it a pause, not a deletion: never threaten to break a client's live system.
- **Taxes:** fees exclude VAT and similar taxes; the invoice states the VAT treatment ([tax basics](international-clients-tax-basics.md)).
- **Third-party costs:** paid by the client directly on their accounts, or passed through at cost with receipts. Say which.

### 6. Term and termination
- Term: until terminated, or fixed per SOW.
- For convenience: either party with written notice (15 to 30 days is common). A minimum commitment on a retainer goes in the SOW, stated plainly.
- For cause: material breach not cured within a stated period after written notice; non-payment counts.
- Effect: pay for work done to the termination date; hand over work in progress and access ([chapter 28, runbook 4](../28-team-secrets-and-access.md#runbook-4-handing-a-project-to-a-client-or-a-buyer)); delete or return data under the DPA; survival of confidentiality, IP, liability and payment clauses.

### 7. Intellectual property
- **Your pre-existing IP stays yours:** tools, libraries, templates, prompts, know-how, anything made before or outside the project.
- **Deliverables made for the client transfer on full payment.** In the US, work by an independent contractor is "work made for hire" only in nine listed categories and only with a signed written agreement, and software usually isn't one of them ([Copyright Office Circular 30](https://www.copyright.gov/circs/circ30.pdf)); otherwise ownership moves only by a signed written transfer (17 U.S.C. 204(a)). So write an **assignment**, not just "work for hire". In many EU countries moral rights can't be assigned; a lawyer will know the local form.
- **Licence-back:** where your pre-existing IP is embedded in the deliverable, the client gets a non-exclusive, perpetual, worldwide, royalty-free licence to use it as part of the deliverable. You keep the right to reuse it elsewhere.
- **Open-source and third-party components** stay under their own licences; list notable ones in the handover.
- **Portfolio rights:** whether you may show the work publicly, and whether the client's name can appear. Ask; many clients say no.

### 8. Confidentiality
Definition (marked or reasonably understood as confidential, including credentials), the standard exclusions (public, already known, received lawfully from a third party, independently developed), use only for the purpose, care at least as for your own, need-to-know disclosure to people bound by similar terms, compelled disclosure with notice where lawful, return or destroy at the end, survival (a fixed period, longer for trade secrets). This usually makes a separate NDA unnecessary.

### 9. Data protection
One clause: where you process personal data on the client's behalf, the DPA applies and prevails for data protection matters ([DPA](dpa.md)).

### 10. Warranties and disclaimers
A narrow warranty (workmanlike services; deliverables materially match the SOW at acceptance; a defect-fix period such as 30 days after acceptance) and a disclaimer of everything else, **to the extent permitted by law**. State plainly that third-party platforms and AI models are outside your control and their availability and outputs are not warranted. Pair the AI disclaimer with real controls ([chapter 09](../09-ai-features.md)), not just words.

### 11. Limitation of liability
- **Exclusion of indirect and consequential loss** (lost profits, lost data, business interruption), mutual.
- **A cap** tied to fees: commonly the fees paid in the previous 3 to 12 months, or the fees under the SOW concerned. A higher cap for confidentiality or data protection breaches is a common compromise.
- **Carve-outs the law requires.** You generally can't exclude liability for fraud, intent or gross negligence, or for death and personal injury. Greek Civil Code Art. 332, for example, voids any advance exclusion for intent or gross negligence, and voids even a slight-negligence exclusion when it sits in terms that weren't individually negotiated. Other countries have their own rules; the EU Unfair Contract Terms Directive 93/13/EEC only covers consumer contracts, so B2B limits depend on national law.
- **GDPR:** between controller and processor, Art. 82(2) makes a processor liable only for breaching processor obligations or acting outside lawful instructions. Fines (Art. 83) can't be contracted away.

### 12. Indemnities
Narrow and mutual: you cover third-party claims that your deliverable infringes their IP (excluding client materials and combinations you didn't make); the client covers claims arising from their content, their data, their instructions, and their use of the system (for example, sending messages without consent). Avoid open-ended "indemnify against all losses" clauses, especially uncapped.

### 13. Disputes and chargebacks
Written notice of a dispute within a stated time, a good-faith resolution period, then courts or arbitration. You may add that the client will raise billing disputes with you before their card issuer; it is evidence, not a block ([payments and chargebacks](payments-and-chargebacks.md)).

### 14. Non-solicitation
A short, time-limited promise not to hire each other's staff or contractors who worked on the project. Enforceability varies by country and US state; keep it narrow and mutual, and never a non-compete on you.

### 15. General
Independent contractor (no employment, partnership or agency); governing law and courts; force majeure; notices (email addresses for notices); assignment only with consent (except to a successor); entire agreement; amendments in writing; severability; counterparts and electronic signatures ([eIDAS Art. 25](https://eur-lex.europa.eu/eli/reg/2014/910/oj), US ESIGN Act).

## Traps

- **Signing the client's paper unread.** Large clients send MSAs with uncapped indemnities, unlimited liability for data breaches, IP assignment of everything you've ever made, net-90 payment, and audit rights at your cost. Each is negotiable.
- **"All IP created during the engagement".** That catches your tools. Limit assignment to deliverables made specifically for the client under a SOW.
- **Liability for platforms you don't control.** If the client's AI provider, hosting or automation platform fails, that shouldn't be your breach. Say so.
- **Deemed acceptance without a real chance to test.** Use a notice that starts a review period ([SOW](sow-and-change-requests.md)).
- **No exit.** Without a termination-for-convenience clause, an unhappy relationship can only end by breach.
- **Hosting what the licence forbids.** If your deliverable runs on a tool with a source-available licence, check that the licence allows the way you run it ([chapter 20](../20-automation-platforms.md#the-licence-what-you-may-sell)).
- **Promising compliance.** "Fully GDPR/HIPAA compliant" is not a deliverable. Describe the measures you implement.

## Negotiation points, and what to say

| Client asks for | A reasonable answer |
|---|---|
| Unlimited liability | A cap tied to fees, a higher cap for data protection or confidentiality breaches, and the legal carve-outs. Explain that the fee level reflects the risk |
| All IP, including your tools | Deliverables yes, on payment; your pre-existing tools stay yours, with a perpetual licence for the client |
| Net 60 or 90 | Net 15 or 30, or a deposit; in the EU, more than 60 days needs express agreement and must not be grossly unfair |
| Audit rights on demand | Once a year, on notice, at their cost, with your documentation first ([DPA](dpa.md#audits)) |
| No termination for convenience | Accept a minimum term in the SOW instead |
| Their governing law | Fine if you can afford to litigate there; otherwise propose yours or neutral arbitration |

## Sources

[Directive 2011/7/EU on late payment](https://eur-lex.europa.eu/eli/dir/2011/7/oj) · [Directive 93/13/EEC](https://eur-lex.europa.eu/eli/dir/1993/13/oj) · GDPR Arts. 82, 83 · [US Copyright Office Circular 30](https://www.copyright.gov/circs/circ30.pdf) and [17 U.S.C. chapter 2](https://www.copyright.gov/title17/92chap2.html) · Greek Civil Code Art. 332 · [eIDAS Regulation](https://eur-lex.europa.eu/eli/reg/2014/910/oj)

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
