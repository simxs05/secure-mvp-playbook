# EU: cross-border selling for solo builders and SMBs

> **Not legal or tax advice.** An engineer's map, checked on 2026-12-22. Article numbers link to the official text on EUR-Lex; recent 2026 events are noted with the source used. Member states implement directives differently, so your own country's law decides the details. Have a lawyer review contracts and an accountant review VAT before you rely on this.

For Greek specifics see [greece.md](greece.md); for US clients see [us.md](us.md). Tax forms and the VAT basics table are in [international tax basics](international-clients-tax-basics.md); this page adds what that one leaves out.

## VAT for B2B services

VAT Directive 2006/112/EC ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2006/112/oj)):

- **Place of supply** for services to a business is where the customer is established (Art. 44). The customer accounts for the VAT under the **reverse charge** (Art. 196).
- **Invoice** for a reverse-charged supply must carry the mention **"Reverse charge"** (Art. 226(11a)), plus the usual particulars in Art. 226 (number, date, both VAT numbers, description, amounts).
- **Recapitulative statement** for intra-EU B2B services (Art. 262), filed in your own country.
- **Check the customer's VAT number** in [VIES](https://ec.europa.eu/taxation_customs/vies/) before the first invoice and keep the result.
- **B2C electronically supplied services** (a self-serve SaaS) are taxed where the consumer is (Art. 58), declared through the **One Stop Shop** with a quarterly return due by the end of the month after the quarter (Art. 369f; [OSS portal](https://vat-one-stop-shop.ec.europa.eu)). Under **€10,000** a year of such cross-border B2C sales, and established in one member state only, your home VAT applies (Art. 59c).
- **VAT in the Digital Age (ViDA)**, Council Directive (EU) 2025/516 ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2025/516/oj)): since 14 April 2025 member states may impose domestic e-invoicing without an EU derogation (Greece already has, see [greece.md](greece.md#2-invoicing-mydata-and-mandatory-b2b-e-invoicing)); from **1 July 2030** structured e-invoicing and digital reporting become mandatory for intra-EU B2B supplies. Pick invoicing software that can export EN 16931 e-invoices.

## Late payment

Late Payment Directive 2011/7/EU ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2011/7/oj)), B2B:

| Rule | Article |
|---|---|
| No date agreed: payment due 30 days after the invoice (or receipt of the services) | Art. 3(3)(b) |
| Contractual terms over 60 days only if expressly agreed and not grossly unfair to the creditor | Art. 3(5) |
| Statutory interest: the reference rate plus at least 8 percentage points | Art. 2(5) |
| Fixed compensation of at least **€40** for recovery costs | Art. 6(1) |
| Public authorities: 30 days, 60 in exceptional cases | Art. 4 |

Each member state has its own transposing law (Greece: [greece.md](greece.md#5-contract-law-points)). A 2023 proposal to replace the directive with a regulation stalled and the Commission listed it for withdrawal in its 2027 work programme (November 2026, [press report](https://en.ara.cat/economy/alert-among-smes-the-european-commission-wants-to-withdraw-the-regulation-late-payments_1_5913189.html)); the directive remains the law.

## Electronic signatures

eIDAS, Regulation (EU) 910/2014 as amended by 2024/1183 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2014/910/oj)):

| Level | Definition | Legal effect |
|---|---|---|
| Electronic signature | Art. 3(10) | Can't be denied legal effect just because it is electronic (Art. 25(1)) |
| Advanced (AdES) | Art. 3(11); uniquely linked to and identifies the signer, under the signer's sole control, detects later changes (Art. 26) | As above; national law decides evidential weight |
| Qualified (QES) | Art. 3(12) | Equivalent to a handwritten signature (Art. 25(2)) and recognised in every member state (Art. 25(3)) |

A typical e-signature platform gives a simple or advanced signature, which is enough for most B2B services contracts. Use a QES where national law requires written form.

## GDPR contracts

- A processor contract with every item in **Art. 28(3)** ([DPA page](dpa.md), [template](../../templates/dpa-template.md)).
- **Records of processing (Art. 30).** Today the Art. 30(5) exemption covers organisations under 250 employees unless the processing is risky, not occasional, or includes special-category or criminal data. The "Omnibus IV" simplification package, adopted by the Council on 11 December 2026 ([Council press release](https://www.consilium.europa.eu/en/press/press-releases/2026/12/11/simplification-council-greenlights-new-laws-to-support-growing-businesses-and-fast-track-digitalisation/)), widens the exemption; it applies only once published in the Official Journal and in force. Keep a simple record anyway: it is your DPA annex, and clients ask for it.
- **DPO (Art. 37(1))** is mandatory only for public bodies, or where core activities involve regular and systematic monitoring on a large scale, or large-scale special-category or criminal data. Most small builders don't need one; document why.
- **Breach notification** to the authority stays at 72 hours (Art. 33). A 2025 "Digital Omnibus" proposal to change it is still in negotiation.
- Transfers outside the EEA: [sub-processors and transfers](subprocessors-and-transfers.md).

## AI Act: transparency for chatbots and generated content

Regulation (EU) 2024/1689 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1689/oj)), as amended by the AI omnibus, Regulation (EU) 2026/1744 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2026/1744/oj), in force 27 July 2026):

| Duty | Who | From |
|---|---|---|
| People must be told they are interacting with an AI system, unless obvious (Art. 50(1)) | **Provider** (whoever builds the system; often you, when you build a client's chatbot) | 2 August 2026 (Art. 113) |
| Machine-readable marking of synthetic audio, image, video and text (Art. 50(2)) | Provider | 2 August 2026; the grace period for systems already on the market ended 2 December 2026 |
| Inform people exposed to emotion recognition or biometric categorisation (Art. 50(3)) | **Deployer** (the client using it) | 2 August 2026 |
| Disclose deepfakes, and AI-generated text published to inform the public on matters of public interest unless a human reviewed it and holds editorial responsibility (Art. 50(4)) | Deployer | 2 August 2026 |
| AI literacy (Art. 4): since 27 July 2026 a duty to take measures to support it, not to guarantee a level | Providers and deployers | 2 February 2025, softened 2026 |

The Commission published a voluntary [Code of Practice on marking and labelling AI-generated content](https://digital-strategy.ec.europa.eu/en/news/commission-publishes-code-practice-marking-and-labelling-ai-generated-content) on 10 June 2026. In your SOW, say who configures the disclosure and who approves the wording ([chapter 29](../29-legal-contracts-for-builders.md#ai-specific-clauses)).

## Data Act: if you sell a SaaS

Regulation (EU) 2023/2854 ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2023/2854/oj)) applies from 12 September 2025 (Art. 50). Chapter VI (switching, Arts. 23 to 31) covers "data processing services", which includes SaaS, and applies to existing contracts too.

- **Contract terms (Art. 25(2)):** the customer can start a switch with at most 2 months' notice; a transition period of at most 30 days (extendable up to 7 months if technically unfeasible, Art. 25(4)); at least 30 days to retrieve data.
- **Switching charges (Art. 29):** until 12 January 2027 only reduced charges at cost; **from 12 January 2027 no switching charges at all**, including egress for switching.
- **Exemptions (Art. 31):** some duties don't apply to services that are mostly custom-built for one customer or not offered at broad commercial scale, or to time-limited test versions. There is **no SME exemption**. A custom automation built for one client is likely in the custom-built bucket; a self-serve SaaS is not.
- Non-binding model terms: Commission Recommendation (EU) 2026/2394 ([EUR-Lex](https://eur-lex.europa.eu/eli/reco/2026/2394)). They don't replace your DPA.

## Consumers: withdrawal for digital content and services

Consumer Rights Directive 2011/83/EU as amended by 2019/2161 ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2011/83/oj)):

- **14-day withdrawal** for distance contracts (Art. 9).
- **Services:** the right ends once the service is fully performed, if (for paid contracts) the consumer gave prior express consent and acknowledged losing the right (Art. 16(a)).
- **Digital content not on a tangible medium:** lost once performance begins, if the consumer consented, acknowledged it, and you confirmed it on a durable medium (Art. 16(m)). Build the consent checkbox and the confirmation email into checkout.
- **Withdrawal button:** from **19 June 2026**, contracts concluded through an online interface need a two-step withdrawal function ("withdraw from contract here" plus confirmation), inserted as Art. 11a by Directive (EU) 2023/2673 ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2023/2673/oj)). Some member states transposed late; check yours.

## Accessibility

The European Accessibility Act, Directive (EU) 2019/882 ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2019/882/oj)), applies from 28 June 2025 (Art. 31) and covers e-commerce services (Art. 2(2)(f)). **Microenterprises providing services** (fewer than 10 employees and turnover or balance sheet of €2 million or less) are exempt (Art. 4(5)). A client SMB above that size selling online is covered; offer accessibility as a deliverable.

## Sources

[VAT Directive](https://eur-lex.europa.eu/eli/dir/2006/112/oj) · [Directive 2025/516 (ViDA)](https://eur-lex.europa.eu/eli/dir/2025/516/oj) · [Late Payment Directive](https://eur-lex.europa.eu/eli/dir/2011/7/oj) · [eIDAS](https://eur-lex.europa.eu/eli/reg/2014/910/oj) · [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj) · [AI Act](https://eur-lex.europa.eu/eli/reg/2024/1689/oj) · [Regulation 2026/1744](https://eur-lex.europa.eu/eli/reg/2026/1744/oj) · [Data Act](https://eur-lex.europa.eu/eli/reg/2023/2854/oj) · [Consumer Rights Directive](https://eur-lex.europa.eu/eli/dir/2011/83/oj) · [Directive 2023/2673](https://eur-lex.europa.eu/eli/dir/2023/2673/oj) · [European Accessibility Act](https://eur-lex.europa.eu/eli/dir/2019/882/oj) · [VIES](https://ec.europa.eu/taxation_customs/vies/) · [OSS](https://vat-one-stop-shop.ec.europa.eu). Checked 2026-12-22.

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
