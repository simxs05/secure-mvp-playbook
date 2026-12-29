# US: selling software and services to US clients

> **Not legal or tax advice.** An engineer's map for non-US sellers and US small businesses, checked on 2026-12-22 against the sources linked. US law is federal plus 50 states; the state rules decide a lot. Have a US lawyer review contracts you rely on and an accountant review tax, especially sales tax.

For the tax forms in detail see [international tax basics](international-clients-tax-basics.md). For the EU and Greece see [eu.md](eu.md) and [greece.md](greece.md).

## Contractor agreements and who owns the code

- **Work made for hire is narrow.** Under [17 U.S.C. 101](https://www.law.cornell.edu/uscode/text/17/101), a work is "made for hire" if made by an employee within the scope of employment, or if specially commissioned in one of nine listed categories (contribution to a collective work, part of an audiovisual work, translation, supplementary work, compilation, instructional text, test, answer material, atlas) **and** both parties sign a written instrument saying so. Software is not one of the nine. So a "work made for hire" clause alone usually doesn't transfer a contractor's code.
- **Assignment needs a signed writing.** A transfer of copyright is "not valid unless" in writing and signed by the owner ([17 U.S.C. 204(a)](https://www.law.cornell.edu/uscode/text/17/204)). Where work for hire does apply, the employer or commissioning party is the author ([201(b)](https://www.law.cornell.edu/uscode/text/17/201)).
- **Practical clause:** "work made for hire to the extent permitted by law; otherwise Contractor assigns". Our [MSA template](../../templates/msa-template.md) uses an assignment on payment with a licence-back of your pre-existing tools. Assignments (not works for hire) can be terminated by the author after 35 years ([17 U.S.C. 203](https://www.law.cornell.edu/uscode/text/17/203)); rarely relevant for software, but it is why US clients prefer both wordings.
- **Contractor or employee.** The IRS looks at behavioral control, financial control and the type of relationship ([IRS](https://www.irs.gov/businesses/small-businesses-self-employed/independent-contractor-self-employed-or-employee)). The Department of Labor published a final rule on 23 November 2026, effective **22 January 2027**, that rescinds its 2024 rule and returns to an economic-reality test with two core factors: control over the work and opportunity for profit or loss ([DOL](https://www.dol.gov/agencies/whd/flsa/misclassification/2026rulemaking)). States can be stricter. For a US SMB hiring contractors, ask an employment lawyer in your state.

## Tax forms

| You are | Give the client | Reporting |
|---|---|---|
| US person (citizen, resident, US entity) | [W-9](https://www.irs.gov/forms-pubs/about-form-w-9) | The payer files a **1099-NEC** if payments reach the threshold: $600 for payments made before 2026, **$2,000 for payments made in 2026**, indexed after that ([IRS](https://www.irs.gov/businesses/small-businesses-self-employed/am-i-required-to-file-a-form-1099-or-other-information-return)). Due to the IRS and the contractor by 31 January ([instructions](https://www.irs.gov/instructions/i1099mec)) |
| Non-US individual or sole proprietor | [W-8BEN](https://www.irs.gov/forms-pubs/about-form-w-8-ben) | Services performed outside the US: generally no US withholding and no 1099 |
| Non-US entity | [W-8BEN-E](https://www.irs.gov/forms-pubs/about-form-w-8-ben-e) | As above |

Without a valid form, a US payer may apply backup withholding at 24% ([Pub. 15](https://www.irs.gov/publications/p15)).

## Sales tax on SaaS

There is no federal sales tax. Each state decides whether SaaS, prewritten software and custom software are taxable, and since [South Dakota v. Wayfair (2018)](https://www.supremecourt.gov/opinions/17pdf/17-494_j4el.pdf) a state can require a remote seller with enough sales there to collect, without physical presence. Check the state's own revenue department, or the [Streamlined Sales Tax taxability matrix](https://www.streamlinedsalestax.org/) for member states (codes for prewritten software delivered electronically and custom software). Custom development and consulting are taxed differently from a SaaS subscription in many states. We give no rates here on purpose; ask an accountant, or use a merchant of record that collects for you.

## Electronic signatures

The ESIGN Act says a signature, contract or record "may not be denied legal effect, validity, or enforceability solely because it is in electronic form" ([15 U.S.C. 7001(a)](https://www.law.cornell.edu/uscode/text/15/7001)). Where a law requires information to be given to a **consumer** in writing, 7001(c) requires their affirmative consent after specific disclosures. State law: the Uniform Electronic Transactions Act is adopted almost everywhere (see the [Uniform Law Commission](https://www.uniformlaws.org/)); New York uses its own statute. B2B services contracts signed on a mainstream e-signature platform are fine.

## Privacy contracts

**California (CCPA as amended by CPRA).** It applies to a "business" that meets one of: annual gross revenue over the indexed threshold (**$26,625,000** for 2025 and 2026; **$28,488,750 from 1 January 2027**, [CPPA](https://www.cppa.ca.gov/regulations/cpi_adjustment.html)); buys, sells or shares personal information of 100,000 or more consumers or households; or makes half its revenue from selling or sharing it (Cal. Civ. Code 1798.140(d)). If your client is one, you are its **service provider** and need a contract:

- [Cal. Civ. Code 1798.100(d)](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf): purposes limited and specified, same level of protection, the business may take reasonable steps to ensure proper use, you notify if you can no longer comply, the business can stop and remediate unauthorised use.
- [1798.140(ag)](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf) ("service provider"): no selling or sharing, no use outside the contracted business purposes or the direct relationship, no combining with other data (with exceptions), and sub-processors notified and bound in writing.
- [11 CCR 7051(a)](https://cppa.ca.gov/regulations/pdf/ccpa_statute_eff_20260101.pdf): nine required terms, including naming the **specific** business purpose (generic wording fails) and helping with consumer requests.

Use our [CCPA service-provider addendum](../../templates/ccpa-service-provider-addendum.md) next to the DPA. New CCPA regulations took effect 1 January 2026: risk assessments from 2026, automated decision-making technology rules from **1 January 2027**, cybersecurity audit certifications phased from 2028 by revenue ([CPPA announcement](https://cppa.ca.gov/announcements/2025/20250923.html)).

**Other states.** Many states now have comprehensive privacy laws with similar processor-contract clauses. Track them with the [IAPP US State Privacy Legislation Tracker](https://iapp.org/resources/article/us-state-privacy-legislation-tracker); a DPA built on GDPR Art. 28 plus the CCPA addendum covers most of the common clauses, but check each state your client names.

## FTC: honest claims, including about AI

Section 5 of the FTC Act prohibits unfair or deceptive acts or practices in commerce ([15 U.S.C. 45(a)](https://www.law.cornell.edu/uscode/text/15/45)). For AI products the FTC's guidance is to not overstate what the AI does or claim it replaces a professional without evidence ([Keep your AI claims in check](https://www.ftc.gov/business-guidance/blog/2023/02/keep-your-ai-claims-check)), and it brought five cases under "Operation AI Comply" in September 2024 ([FTC](https://www.ftc.gov/news-events/news/press-releases/2024/09/ftc-announces-crackdown-deceptive-ai-claims-schemes)). One of them (Rytr) was set aside in December 2025 ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/12/ftc-reopens-sets-aside-rytr-final-order-response-trump-administrations-ai-action-plan)); deceptive performance and earnings claims remain the core risk. Keep marketing claims on client sites as specific as the evidence.

## Children: COPPA

If a site or app is directed to children **under 13**, or you know you collect their data, COPPA applies ([16 CFR Part 312](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312)). The amended rule took effect 23 June 2025 with general compliance by **22 April 2026** ([Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule)). Ask before building anything for kids. Separate state laws now send age signals to **ordinary** mobile apps too, and California's starts on 1 January 2027 ([chapter 37](../37-mobile-apps-and-stores.md#5-age-ratings-and-age-signals)).

## Calls and texts: TCPA

[47 U.S.C. 227](https://www.law.cornell.edu/uscode/text/47/227) restricts autodialed and prerecorded or artificial-voice calls and texts without consent. AI-generated voices count as "artificial" ([FCC 24-17](https://docs.fcc.gov/public/attachments/FCC-24-17A1.pdf)). People can sue for $500 per violation, and a court may, in its discretion, triple it for willful or knowing violations (227(b)(3)). The FCC's "one-to-one consent" rule was vacated by the Eleventh Circuit in January 2025 ([summary](https://www.mofo.com/resources/insights/250130-eleventh-circuit-vacates-fcc-s-tcpa-one-to-one-consent-rule)). Since 25 November 2026 an opt-out from an informational message may be limited to that category ([FCC](https://www.govinfo.gov/content/pkg/FR-2026-10-26/html/2026-21821.htm)); treating STOP as stop everything is safer. Put consent ownership on the client in the SOW and keep consent records.

## Accessibility: ADA

- **Private businesses (Title III).** DOJ's 2022 guidance says businesses open to the public must make their websites accessible, without setting a technical standard ([ada.gov](https://www.ada.gov/resources/web-guidance/)). Website accessibility lawsuits are common, so offer WCAG conformance as a priced deliverable and don't promise "ADA compliant" in marketing.
- **State and local governments (Title II).** WCAG 2.1 AA is required. An interim final rule of 20 April 2026 moved the dates to **26 April 2027** (populations of 50,000 or more) and **26 April 2028** (smaller entities and special districts) ([ada.gov](https://www.ada.gov/title-ii-web-rule/), [Federal Register](https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web)).

## Governing law

US clients usually want their state's law and courts. For a non-US seller that means defending a claim abroad; a liability cap and a pre-litigation negotiation clause matter more than the choice of law. Ask a US lawyer if the contract value justifies it.

## Sources

US Code via [Cornell LII](https://www.law.cornell.edu/uscode/text) (17 U.S.C. 101, 201, 203, 204; 15 U.S.C. 45, 7001; 47 U.S.C. 227) · [IRS](https://www.irs.gov/) · [DOL](https://www.dol.gov/agencies/whd/flsa/misclassification/2026rulemaking) · [CPPA](https://cppa.ca.gov/) · [IAPP tracker](https://iapp.org/resources/article/us-state-privacy-legislation-tracker) · [FTC](https://www.ftc.gov/) · [FCC 24-17](https://docs.fcc.gov/public/attachments/FCC-24-17A1.pdf) · [ada.gov](https://www.ada.gov/) · [Wayfair](https://www.supremecourt.gov/opinions/17pdf/17-494_j4el.pdf). Checked 2026-12-22.

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
