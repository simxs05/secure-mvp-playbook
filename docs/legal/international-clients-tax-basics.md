# International clients: tax basics

> **This is not tax advice.** It explains what some common forms and VAT rules are, checked in December 2026 against the IRS and EU legislation, so you can have a useful conversation with an accountant. Your own country's income tax, social security and invoicing rules (for example e-invoicing reporting) apply on top and are not covered here. Get an accountant before your first international invoice.

## US clients: W-8BEN, W-8BEN-E and W-9

US businesses ask contractors for a form so they know whether to withhold US tax and what to report. The forms go **to the client (the payer), not to the IRS**.

| Form | Who fills it in | What it does |
|---|---|---|
| **W-9** | US persons (citizens, residents, US entities) | Gives the payer your US taxpayer number; you will typically get a 1099 |
| **W-8BEN** | Foreign **individuals**, including sole proprietors | Certifies you are not a US person; can claim treaty benefits |
| **W-8BEN-E** | Foreign **entities** (companies, partnerships) | The same for an entity, plus its entity classification |

Source: [IRS Instructions for Form W-8BEN](https://www.irs.gov/instructions/iw8ben). A sole proprietor is an individual for this purpose; use W-8BEN, not W-8BEN-E.

**What it does and doesn't do:**

- **Services performed outside the US are generally foreign-source income** for US purposes ([IRS: source of income](https://www.irs.gov/individuals/international-taxpayers/source-of-income-personal-service-income)), so a non-US contractor working from home abroad is generally not subject to US withholding on that pay. The W-8BEN documents your foreign status so the payer doesn't apply backup withholding or issue a 1099. You are taxed in your country of residence instead.
- **Treaty claims (Part II)** matter for **US-source** income. If you perform services while physically in the US, the rules differ (independent contractors use Form 8233 for a treaty exemption on that pay); ask an accountant before any US trip that involves work.
- **Reporting:** the 1099-NEC is for payments to US persons. US-source payments to foreign persons are reported on Form 1042-S; foreign-source service pay is generally on neither ([Pub. 515](https://www.irs.gov/publications/p515), [1099 instructions](https://www.irs.gov/instructions/i1099mec)).
- **Tax number:** line 6 takes the tax identification number from your country of residence. A US number (SSN or ITIN) isn't needed if you give a foreign one.
- **Validity:** a W-8BEN stays valid until the last day of the third calendar year after the year you sign it, unless something changes; after a change in circumstances (address, residence, becoming a company) you must tell the payer and give a new form within 30 days.

What it is not: it isn't registration with the IRS, it isn't an approval, and it doesn't replace any obligation at home.

## EU VAT on services

Under the VAT Directive 2006/112/EC ([EUR-Lex](https://eur-lex.europa.eu/eli/dir/2006/112/oj)):

| Customer | Place of supply | What you do (in general) |
|---|---|---|
| **Business in another EU country** | Where the customer is established (Art. 44) | **Reverse charge**: the customer accounts for VAT (Art. 196). Your invoice shows no VAT, both VAT numbers, and the words **"Reverse charge"** (Art. 226(11a)). Check the customer's VAT number in [VIES](https://ec.europa.eu/taxation_customs/vies/). Report the supply in your recapitulative statement (Art. 262) |
| **Business outside the EU** (for example the US) | Where the customer is established (Art. 44): outside the EU | Outside the scope of EU VAT. Your national rules say what the invoice must state; keep evidence the customer is a business abroad |
| **Business in your own country** | Your country | Charge your local VAT, unless you are under a small-business exemption |
| **Consumer in another EU country, electronically supplied services** (SaaS, downloads) | Where the consumer is (Art. 58) | Charge the consumer's country's VAT, usually through the **One Stop Shop (OSS)**. If you are established in only one member state and your total cross-border B2C sales of these services stay under **€10,000** a year, your home-country VAT applies instead (Art. 59c) |

Notes:

- **Custom development, consulting and setup** are generally not "electronically supplied services"; a self-serve SaaS subscription generally is. The difference decides which B2C rule applies. Ask an accountant where your service falls.
- A **payment platform acting as merchant of record** collects and remits VAT and sales tax for you; a plain payment processor does not.
- **US sales tax** on SaaS and digital services depends on the state and is out of scope here; ask an accountant if you sell a product to US customers at volume.

## Before the first invoice

- [ ] Registered as required in your country (business activity, tax number, social security), with an accountant's confirmation
- [ ] Invoice template with your registered name and details, the client's details, VAT treatment wording, and the service period
- [ ] VIES check for EU business clients; evidence of business status for non-EU clients
- [ ] The right US form ready for US clients (W-8BEN for individuals and sole proprietors, W-8BEN-E for entities)
- [ ] Records kept for as long as your country requires

## Sources

[IRS Instructions for Form W-8BEN](https://www.irs.gov/instructions/iw8ben) · [IRS: source of income, personal services](https://www.irs.gov/individuals/international-taxpayers/source-of-income-personal-service-income) · [IRS Publication 515](https://www.irs.gov/publications/p515) · [IRS Instructions for Forms 1099-MISC and 1099-NEC](https://www.irs.gov/instructions/i1099mec) · [VAT Directive 2006/112/EC](https://eur-lex.europa.eu/eli/dir/2006/112/oj), Arts. 44, 58, 59c, 196, 226, 262 · [VIES](https://ec.europa.eu/taxation_customs/vies/)

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
