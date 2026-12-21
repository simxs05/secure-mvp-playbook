# Privacy law deltas on top of the GDPR baseline

What changes for a small web product when it has users outside the EU, compared with [chapter 10](10-privacy-and-gdpr.md) and [chapter 17](17-privacy-policy-and-terms.md). Checked against the official texts on 2026-12-22. **Not legal advice:** laws and thresholds change, so check the linked text before you rely on a number, and have a lawyer review anything high-risk.

## United Kingdom: UK GDPR, DPA 2018, PECR, Data (Use and Access) Act 2025

- **Applies to:** the same scope as the GDPR. A controller outside the UK that targets or monitors people in the UK needs a UK representative (UK GDPR Art. 27), unless processing is occasional, low risk and involves no large-scale special-category data.
- **DUAA changes are in force:** most from 5 Feb 2026, the complaints duty from 19 Jun 2026 ([SI 2026/82](https://www.legislation.gov.uk/uksi/2026/82/made)).
- **Cookies:** no consent needed for storage used only for statistics to improve your own service, or for appearance and functionality, if you give clear information and a free, simple way to object ([DUAA Sch. 12](https://www.legislation.gov.uk/ukpga/2025/18/schedule/12)). Advertising and tracking still need consent.
- **Marketing email:** consent, or the soft opt-in for existing customers and similar products with an opt-out in every message ([PECR reg. 22](https://www.legislation.gov.uk/uksi/2003/2426/regulation/22)).
- **Fines:** PECR breaches (cookies, email) now reach £17.5m or 4% of worldwide turnover ([DUAA Sch. 13](https://www.legislation.gov.uk/ukpga/2025/18/schedule/13)).
- **Rights requests:** one month, extendable by two months for complex or numerous requests; the clock stops while you wait for information you need to identify what is asked ([UK GDPR Art. 12A, DUAA s.76](https://www.legislation.gov.uk/ukpga/2025/18/section/76)).
- **Complaints:** offer an easy way to complain (for example a form) and acknowledge within 30 days ([DUAA s.103](https://www.legislation.gov.uk/ukpga/2025/18/section/103)).
- **Breach:** regulator within 72 hours where feasible ([Art. 33](https://www.legislation.gov.uk/eur/2016/679/article/33)). The ICO became the Information Commission on 30 Sep 2026.
- **Fee:** UK controllers pay the data protection fee, £52 for the smallest tier ([reg. 3](https://www.legislation.gov.uk/uksi/2018/480/regulation/3)).

## California: CCPA as amended by CPRA

- **Applies to:** a for-profit business doing business in California that meets one of: gross revenue above $26,625,000 (rising to **$28,488,750 on 1 Jan 2027**), buys, sells or shares personal information of 100,000+ residents or households, or earns 50%+ of revenue from selling or sharing it ([CPPA CPI adjustment](https://www.cppa.ca.gov/regulations/cpi_adjustment.html), [FAQ](https://cppa.ca.gov/faq.html)).
- **Notice:** privacy policy with the CCPA disclosures; "Do Not Sell or Share" and "Limit the Use of My Sensitive Personal Information" links, or one "Your Privacy Choices" link (11 CCR §7015).
- **GPC:** a business that sells or shares must treat an opt-out preference signal such as Global Privacy Control as a valid opt-out, and since 1 Jan 2026 must display whether it honoured it (11 CCR §7025; [regulations](https://cppa.ca.gov/regulations/pdf/ccpa_statute_eff_20260101.pdf)). The example Worker already reads `Sec-GPC` ([`src/gpc.ts`](../examples/worker/src/gpc.ts)).
- **Requests:** acknowledge know/delete/correct requests within 10 business days, answer within 45 calendar days (plus 45 with notice); opt-outs within 15 business days (11 CCR §7021, §7026).
- **Breach:** Civ. Code §1798.82 (notify residents; sample notice to the Attorney General when more than 500 residents are affected, [AG page](https://oag.ca.gov/privacy/databreach/reporting)). Check the current deadline in the statute: it was amended in 2025.
- **New regulations** (effective 1 Jan 2026): risk assessments, cybersecurity audits and automated decision-making rules, phased to 2027-2030 ([CPPA](https://cppa.ca.gov/regulations/ccpa_updates.html)).

## Other US states

About two dozen states have comprehensive privacy laws (23 per [FPF, Dec 2026](https://fpf.org/blog/fpf-releases-third-annual-report-on-the-state-comprehensive-privacy-law-landscape/)); the count changes every year, so use the [IAPP tracker](https://iapp.org/resources/article/us-state-privacy-legislation-tracker). Several require honouring universal opt-out signals such as GPC, including Colorado, Connecticut, Oregon, Texas, Montana, New Jersey and others. Texas and Nebraska have no numeric threshold: they apply to any business that is not a small business under the SBA definition. Practical default: honour GPC everywhere and offer one opt-out flow for all US users.

## Brazil: LGPD (Lei 13.709/2018)

- **Applies to:** processing in Brazil, offering goods or services to people in Brazil, or data collected in Brazil, wherever you are ([Art. 3](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)).
- **Access requests:** full answer within 15 days (Art. 19).
- **Breach:** notify the ANPD and affected people within 3 business days when the incident may cause relevant risk or harm; doubled for small processing agents (Resolução CD/ANPD 15/2024, [ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis/comunicacao-de-incidentes-de-seguranca)).
- **DPO (encarregado):** required by Art. 41; small processing agents are exempt unless high risk, but must offer a contact channel (Resolução CD/ANPD 2/2022, Art. 11).

## India: DPDP Act 2023 and DPDP Rules 2025

- **Applies to:** digital personal data processed in India, and processing outside India connected with offering goods or services to people in India (Act s.3).
- **Status:** Rules notified November 2025. Consent Manager rules apply from November 2026; notice, security, breach, retention and rights duties from about **May 2027** (18 months after publication).
- **What changes then:** a standalone itemised notice; withdrawal of consent as easy as giving it; publish a grievance process with a response time of at most 90 days; breach: tell affected people without delay and send the Data Protection Board a detailed report within 72 hours. Only Significant Data Fiduciaries need a DPO; everyone else publishes a contact.
- **Text:** [Act](https://www.indiacode.nic.in/bitstream/123456789/22037/2/a2023-22.pdf), [MeitY](https://www.meity.gov.in/).

## Canada: PIPEDA and Quebec Law 25

- **PIPEDA** covers personal information in commercial activity ([OPC](https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/pipeda_brief/)). Access requests: 30 days, extendable by 30 with notice. Breaches with a real risk of significant harm: report to the OPC and notify people as soon as feasible; keep a record of every breach for 2 years ([OPC guidance](https://www.priv.gc.ca/en/privacy-topics/business-privacy/breaches-and-safeguards/privacy-breaches-at-your-business/gd_pb_201810/)).
- **Quebec** (private-sector act, P-39.1): the person in charge of privacy is by default the person with the highest authority, and their title and contact go on your website; a privacy impact assessment before sending personal information outside Quebec (for example to a US host); notify the CAI promptly of incidents with a risk of serious harm and keep an incident register for 5 years; answer requests within 30 days ([CAI](https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/responsable-protection-renseignements-personnels-entreprise)).

## Switzerland: revised FADP (in force 1 Sep 2023)

- **Applies to:** anything with an effect in Switzerland (Art. 3).
- **Representative:** only if processing about people in Switzerland is large scale, regular and high risk (Art. 14); rare for an MVP. A DPO is optional.
- **Breach:** notify the FDPIC as quickly as possible when a breach is likely to lead to a high risk (Art. 24). No fixed hours.
- **Access:** generally within 30 days, free (Art. 25; Ordinance Arts. 18-19).
- **Records:** fewer than 250 employees are exempt unless they process large volumes of sensitive data or do high-risk profiling.
- **Fines** fall on the responsible individual: up to CHF 250,000 for wilful breaches.
- **Text:** [FADP](https://www.fedlex.admin.ch/eli/cc/2022/491/en), [Ordinance](https://www.fedlex.admin.ch/eli/cc/2022/568/en).

---

[Privacy by design (ch. 10)](10-privacy-and-gdpr.md) · [Privacy policy and terms (ch. 17)](17-privacy-policy-and-terms.md) · [Contents](../README.md#contents)
