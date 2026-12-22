# Greece: selling software, web and automation services

> **Not legal or tax advice.** An engineer's map, checked on 2026-12-22 against the sources linked on each line. Greek tax rules change often, sometimes several times a year. Before your first invoice, have a Greek accountant (λογιστής) confirm your set-up, and have a lawyer review contracts you rely on. Where a line says "secondary source", the official text was paywalled or would not load; treat it as a lead to confirm.

Who this is for: (a) a **solo builder** working as a sole proprietor (ατομική επιχείρηση, "μπλοκάκι") and (b) a **small company** (ΙΚΕ, ΟΕ, ΕΕ) selling projects, retainers or a SaaS to clients in Greece, the EU and the US. For the EU-wide rules see [eu.md](eu.md); for US clients see [us.md](us.md); for what to set up first see [solo-vs-smb.md](solo-vs-smb.md).

## 1. Legal form: who signs and who is liable

| Form | Liability for business debts | What changes in your contracts | Source |
|---|---|---|---|
| **Ατομική επιχείρηση** (sole proprietor) | Unlimited: your personal assets answer for business debts | You sign as the individual, under your full name and ΑΦΜ, even if you use a trading name. A liability cap in the MSA is your main protection | General rule; see [chapter 29](../29-legal-contracts-for-builders.md#process) |
| **ΙΚΕ** (private company) | Only the company is liable, with its own assets, except a partner who gave guarantee contributions (εγγυητικές εισφορές). Minimum capital €1 | The company signs, through its administrator (διαχειριστής). Clients may ask for a personal guarantee; that undoes the protection for that contract | Law 4072/2012 Art. 43 paras 2 and 3 ([lawspot.gr](https://www.lawspot.gr/nomothesia/n-4072-2012/arthro-77-nomos-4072-2012-kefalaiakes-eisfores/), secondary; [Ministry circular K1-1084/2012](https://services.eea.gr/CMS/site/files/E_K1-1084.pdf)) |
| **ΟΕ** (general partnership) | All partners jointly, without limit and for the whole debt (εις ολόκληρον). Agreements limiting that have no effect against third parties | The partnership signs; every partner is still on the hook | Law 4072/2012 Arts. 249 and 258 (secondary) |
| **ΕΕ** (limited partnership) | At least one general partner with unlimited liability and at least one limited partner | As ΟΕ, for the general partner | Law 4072/2012 Art. 271 (secondary) |

Company formation and registration in the General Commercial Registry (ΓΕΜΗ) go through the One-Stop Shops (Υπηρεσίες Μιας Στάσης) under Law 4919/2022 ([circular 52871/2022](https://www.taxheaven.gr/circulars/39560/52871-23-5-2022), secondary). Whether a non-merchant freelancer must also register in ΓΕΜΗ depends on the list in Art. 16(1) of that law: **check with an accountant**.

Choosing a form is a tax and social-security decision as much as a liability one. Ask an accountant to model both for your expected profit.

## 2. Invoicing: myDATA and mandatory B2B e-invoicing

**myDATA** is AADE's electronic books platform. Since 1 January 2021 the issuer transmits the data of every sales document; expense and classification data go there too. Governing decision: **Α.1138/2020** (ΦΕΚ Β΄2470/2020), amended many times and still in force. Official page: [aade.gr/mydata](https://www.aade.gr/mydata) · [decision text](https://aade.gr/sites/default/files/2020-10/a1138_0.pdf).

**Mandatory B2B e-invoicing (ηλεκτρονική τιμολόγηση).** Legal basis: Law 5222/2025 Art. 239, which added para 6 to Art. 14 of Law 4308/2014; implementing decision **Α.1128/2025**, amended by **Α.1044/2026** and **Α.1197/2026**. AADE page: [aade.gr/node/15728](https://aade.gr/node/15728). Decision texts: [Α.1128/2025](https://www.taxheaven.gr/circulars/51018/a-1128-2025), [Α.1197/2026](https://www.taxheaven.gr/circulars/55463/a-1197-2026) (secondary).

| Who | Electronic-only issuing from | Notes |
|---|---|---|
| Businesses with gross revenue over €1,000,000 in their 2023 income tax return | **2 March 2026** | Old methods allowed in parallel until 3 May 2026 |
| Everyone else | **2 November 2026** | Transition until **31 January 2027** if you filed the start declaration (Δήλωση Έναρξης Ηλεκτρονικής Έκδοσης Στοιχείων) with a start date no later than 2 November 2026 |
| All recipients | Must accept e-invoices from 2 March 2026 | |

Scope: domestic B2B, B2G, and B2B with non-EU businesses. Not B2C. Routes: a certified e-invoicing provider (Πάροχος Ηλεκτρονικής Τιμολόγησης) or AADE's free apps (timologio, myDATAapp). For a solo builder with a few invoices a month, AADE's free app is usually enough; confirm with your accountant that it fits your case.

**Deadline to issue an invoice for services:** by the 15th of the month after the service is completed; for continuing services, by the 15th of the month after the period in which a part of the fee falls due. Law 4308/2014 Art. 11 ([taxheaven.gr](https://www.taxheaven.gr/circulars/20153/arora-oi-allages-sto-xrono-ekdoshs-twn-timologiwn-symfwna-me-ta-e-l-p), secondary).

Checklist for the invoice itself: [`templates/invoice-checklist-greece-eu.md`](../../templates/invoice-checklist-greece-eu.md).

## 3. VAT

All references are to the VAT Code, **Law 5144/2024**, as consolidated by AADE ([PDF, version 2026-04](https://www.aade.gr/sites/default/files/2026-04/n.5144_2024.pdf)).

| Rule | What it says | Article |
|---|---|---|
| Standard rate | **24%** (reduced rates 13%, 6%, 4% for listed goods and services) | Art. 26(1), Annex III |
| Small business exemption | Exempt if annual turnover excluding VAT is **no more than €10,000** in both the previous and the current year; can apply from the start of activity. Going over during the year ends the exemption from that moment | Art. 44, 44α(1), 44δ |
| EU cross-border SME scheme | From 1 January 2025 a small business can use exemptions in other member states, with EU-wide turnover up to €100,000 and quarterly reporting | Arts. 44β, 44γ (added by Law 5222/2025 Art. 228); [AADE info page](https://www.aade.gr/diethni-themata/enimerosi-epiheiriseon-shetika-me-neo-eidiko-kathestos-mikron-epiheiriseon-stin-ee-opos-tha-efarmostei-apo) |
| B2B services to an EU business | Place of supply is where the customer is: no Greek VAT, the customer reverse-charges | Art. 18(2)(a) |
| Your duties on intra-EU B2B services | Use your VAT number with the **EL** prefix, put the customer's VAT number (with country prefix) on the invoice, and file a **recapitulative statement** (ανακεφαλαιωτικός πίνακας) | Art. 41(5) |
| Recapitulative statement | Form Φ4, filed monthly for the previous month | Decision [Α.1222/2020](https://aade.gr/sites/default/files/2020-10/a1222fek.pdf); exact day: check with an accountant |
| B2B services to a non-EU business (for example the US) | Place of supply is outside Greece, so no Greek VAT; keep evidence the customer is a business abroad | Art. 18(2)(a) |

Not verified here, so **check with an accountant**: the exact Greek invoice wording for reverse charge ("Αντίστροφη επιβάρυνση" is the usual phrase; the EU rule is the English mention "Reverse charge", see [eu.md](eu.md#vat-for-b2b-services)), and how to activate your VAT number for intra-EU transactions (VIES) before your first EU invoice. The small-business exemption and reverse-charge sales interact; ask before invoicing EU clients while exempt.

## 4. Income tax, withholding and social security (high level)

| Item | Rule | Source |
|---|---|---|
| Withholding on fees | A business paying you fees for technical, management, consulting or similar services withholds **20%** (παρακράτηση φόρου) when the transaction is over **€300**. You credit it against your income tax | Income Tax Code (ΚΦΕ) Law 4172/2013 Art. 64(1)(δ); [AADE FAQ](https://www.aade.gr/sites/default/files/2026-01/FAQs_vev_amoiv_epixeirimat_2025.pdf) |
| Tax scale for business income (tax year 2026) | 9% up to €10,000, 20% to €20,000, 26% to €30,000, 34% to €40,000, 39% to €60,000, 44% above; lower rates for ages up to 30 | ΚΦΕ Arts. 15(1) and 29(1) as amended by Law 5246/2025 ([taxheaven.gr](https://www.taxheaven.gr/news/75344/klimakes-forologias-2026), secondary) |
| Advance tax (προκαταβολή) | 55% for individuals, halved for the first return with business income. A phased reduction was announced in 2026; the current rate and start year are **not confirmed here: check with an accountant** | ΚΦΕ Arts. 69 and 70 (secondary) |
| Τέλος επιτηδεύματος | Abolished for individuals from tax year 2024; companies still pay | Law 5162/2024 Art. 3 ([ΦΕΚ, aade.gr](https://www.aade.gr/sites/default/files/2024-12/Ν%205162%202024%20ΦΕΚ%20198.pdf)) |
| EFKA contributions | Self-employed people (μη μισθωτοί) pick a contribution category each year; amounts rose 2.5% from 1 January 2026 | e-ΕΦΚΑ circular 6/2026 ([taxheaven.gr](https://www.taxheaven.gr/circulars/52023/egkyklios-e-efka-6-2026)); [efka.gov.gr](https://www.efka.gov.gr/) |

For EU or US clients the withholding above does not apply (it is a Greek payer's duty). A US client asks you for a W-8BEN instead; see [international tax basics](international-clients-tax-basics.md).

## 5. Contract law points

- **Liability exclusions.** Civil Code (ΑΚ) Art. 332(1): an advance agreement excluding or limiting liability for intent or gross negligence (δόλος, βαριά αμέλεια) is void. Art. 332(2) extends this to slight negligence in some cases ([text, taxheaven.gr](https://www.taxheaven.gr/law/π.δ.456/1984/arthro/332), secondary; confirm the current wording). Draft caps "to the extent permitted by law" with these carve-outs.
- **Contractor or employee.** A long-running, exclusive, full-time "freelance" relationship with one client, working their hours under their direction, risks being treated as dependent employment (εξαρτημένη εργασία) rather than a contract for work (σύμβαση έργου), with back contributions and penalties for the client. The formal conditions (written contract, notification to ΕΡΓΑΝΗ) were **not verified here: ask a lawyer or accountant** before signing a monthly retainer that looks like a job. For digital platforms, Law 4808/2021 Art. 69 sets a rebuttable presumption of no dependent employment ([EFKA circular 21/2022](https://www.taxheaven.gr/circulars/39626/egkyklios-e-efka-21-2022)).
- **Electronic signatures.** Law 4727/2020 implements eIDAS. Art. 15: private documents with a **qualified** electronic signature must be accepted by public bodies, courts and private parties. Art. 16(1): a qualified signature meets the written-form requirement (ΑΚ Art. 160); Art. 16(2): documents with an **advanced** signature are freely assessed as evidence ([ΦΕΚ text](https://dsanet.gr/Epikairothta/Nomothesia/N4727_184.htm)). For ordinary B2B services contracts a simple e-signature platform is usually fine; if a law requires written form, use a qualified signature (ask your lawyer which provider fits).
- **Late payment.** Law 4152/2013, subparagraph Ζ, transposes Directive 2011/7/EU (Ministry [circular](https://www.taxheaven.gr/circulars/16483/arora-katapolemhsh-kaoysterhsewn-plhrwmwn-stis-emporikes-synallages)). B2B: statutory interest at the ECB reference rate plus 8 points (Ζ.3(6)), a flat **€40** per claim without reminder (Ζ.7(1)), and payment terms over 60 days only if expressly agreed and not grossly unfair (Ζ.4(5)). Public authorities: Ζ.5.
- **Selling to consumers.** Law 2251/1994: 14-day withdrawal right for distance contracts (Art. 3ε, exceptions in Art. 3ιβ) ([lawspot.gr](https://www.lawspot.gr/nomothesia/n-2251-1994/arthro-3e-nomos-2251-1994-dikaioma-ypanahorisis/)), and control of standard terms (Art. 2). The law was amended again in 2026, so check current numbering with a lawyer.

## 6. GDPR in Greece

- **Law 4624/2019** supplements the GDPR. Age of digital consent for information society services: **15** (Art. 21; [Bird & Bird summary](https://childreninthedigitalworld.twobirds.com/home/greece), secondary). The law also has rules on sensitive data and employee data (including CCTV); read them before you build HR or monitoring features.
- **Hellenic DPA (Αρχή Προστασίας Δεδομένων).** Complaints go through [gov.gr](https://www.gov.gr/org/dpa/kataggelies/kataggelia-parabiases-tes-nomothesias-gia-ta-prosopika-dedomena); English page: [dpa.gr](https://dpa.gr/en/individuals/complaint-to-the-hellenic-dpa). The DPA asks people to try the controller first, so answer data requests quickly.
- **Cookies.** Law 3471/2006 Art. 4(5): only strictly necessary cookies are exempt from consent; analytics such as Google Analytics need prior consent. The DPA published cookie guidance on 25 February 2020 ([IAPP report](https://www.iapp.org/news/a/greek-dpa-issues-guidelines-on-cookies-and-trackers), secondary). Background: [privacy jurisdictions](../privacy-jurisdictions.md).

## 7. Clause snippets

Written in English on purpose: a Greek-language clause should be drafted or checked by a Greek lawyer. Use these as drafting notes.

- **Governing law:** "This Agreement is governed by Greek law. The courts of Athens have exclusive jurisdiction." (With a consumer, their mandatory local protections apply anyway.)
- **Late payment:** "Late amounts carry default interest under Law 4152/2013 subparagraph Ζ (ECB reference rate plus 8 percentage points) and fixed recovery compensation of €40 per invoice."
- **VAT:** "Fees exclude VAT. VAT at the Greek rate is added for clients established in Greece. For business clients established in another EU member state, the service is subject to the reverse charge."

## Sources

[VAT Code, Law 5144/2024 (AADE consolidation)](https://www.aade.gr/sites/default/files/2026-04/n.5144_2024.pdf) · [myDATA](https://www.aade.gr/mydata) · [AADE e-invoicing page](https://aade.gr/node/15728) · [AADE FAQ on business income](https://www.aade.gr/sites/default/files/2026-01/FAQs_vev_amoiv_epixeirimat_2025.pdf) · [Law 5162/2024](https://www.aade.gr/sites/default/files/2024-12/Ν%205162%202024%20ΦΕΚ%20198.pdf) · [Law 4727/2020](https://dsanet.gr/Epikairothta/Nomothesia/N4727_184.htm) · [HDPA](https://dpa.gr/en/individuals/complaint-to-the-hellenic-dpa) · [e-EFKA](https://www.efka.gov.gr/) · secondary sources as marked. All checked 2026-12-22.

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
