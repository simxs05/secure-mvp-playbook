# 34 · What gets apps sued: consumer law and honest UX

> **Not legal advice.** An engineer's map of US, EU and some UK rules, checked on 2026-12-29 against the sources linked. States differ, and several rules change on 1 January 2027. Ask a lawyer before you rely on it.

Most of this chapter is about selling to **consumers**. The privacy pages are in [chapter 17](17-privacy-policy-and-terms.md), data handling in [chapter 10](10-privacy-and-gdpr.md), billing code in [chapter 33](33-billing-and-subscriptions.md), and the contract side in [EU](legal/eu.md) and [US](legal/us.md).

## What goes wrong

The paperwork says one thing and the screen does another. Regulators read the screen.

- **Easy in, hard out.** Amazon agreed in September 2025 to pay a $1 billion civil penalty and $1.5 billion in refunds over Prime sign-up and cancellation ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/09/ftc-secures-historic-25-billion-settlement-against-amazon)). Rocket Money, an app that helps people manage subscriptions, settled for $27.5 million in December 2026 over its own hard-to-cancel subscription ([FTC](https://www.ftc.gov/legal-library/browse/cases-proceedings/232-3024-rocket-money-inc)).
- **Reviews written in-house.** The FTC says TruHeight's staff wrote thousands of five-star "customer" reviews. The proposed settlement is $750,000 ([FTC, April 2026](https://www.ftc.gov/news-events/news/press-releases/2026/04/ftc-takes-action-against-truheight-deceptive-unsubstantiated-advertising-supposed-height-enhancing)).
- **A small mandatory fee shown late.** A £3 booking fee missing from the first price cost the AA's driving schools a £4.2 million fine and over £760,000 in refunds ([CMA, April 2026](https://www.gov.uk/government/news/cma-orders-the-aa-and-bsm-driving-schools-to-refund-learner-drivers-over-drip-pricing)).

## The decisions

### Subscriptions: sign-up, renewal, cancellation

**There is no federal "click-to-cancel" rule in force.** The Eighth Circuit vacated the FTC's 2024 rule in July 2025 because the agency skipped a required analysis. The FTC restarted with an advance notice on 13 March 2026 ([Federal Register](https://www.govinfo.gov/content/pkg/FR-2026-03-13/html/2026-04952.htm)). We found no proposed rule since. Other laws still punish hard cancellation:

| Where | What applies | What it asks of the product |
|---|---|---|
| US, federal | ROSCA, [15 U.S.C. 8403](https://www.law.cornell.edu/uscode/text/15/8403), online sales to consumers | Material terms before you take billing details, express informed consent before charging, a simple way to stop charges |
| California | Automatic Renewal Law, amended from 1 July 2025 ([Attorney General](https://oag.ca.gov/node/608083)) | Express consent to renewal. Online sign-up means online cancellation, with no obstruction. A yearly reminder. Notice 15 to 45 days before renewal of terms of a year or more, 3 to 21 days before a trial over 31 days ends, 7 to 30 days before a fee change |
| New York City | Rule in force since 1 October 2026 ([text](https://www.nyc.gov/content/dam/nycgov/nyc-main/pdf/2026/Click-to-Cancel-Rule.pdf)) | Cancelling as easy as signing up, through the same medium. $525 for a first violation, up to $3,500 |
| EU | Art. 11a, [Consumer Rights Directive](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02011L0083-20260927), from 19 June 2026 | A visible "withdraw from contract here" function during the withdrawal period, then "confirm withdrawal", then an acknowledgement with content, date and time |
| Germany | [BGB § 312k](https://www.gesetze-im-internet.de/bgb/__312k.html) | A permanent button "Verträge hier kündigen", a confirmation page with "jetzt kündigen", and instant confirmation. Without it the consumer can cancel at any time with no notice |
| UK | DMCC Act 2024 [Part 4, Chapter 2](https://www.legislation.gov.uk/ukpga/2024/13/part/4/chapter/2), in force **1 January 2027** ([commencement](https://www.legislation.gov.uk/uksi/2026/1365/made)) | Reminders before the first payment after a trial and roughly every six months. Online exit with no unnecessary steps. A new 14-day cooling-off period after a trial converts or a contract renews for 12 months or more. Applies to contracts made from that date ([regulations](https://www.legislation.gov.uk/uksi/2026/1275/made)) |

Withdrawal and cancellation are **two different functions**. Withdrawal undoes a recent distance contract, normally within 14 days, with a refund. Cancellation ends a running one. Germany requires both ([§ 356a](https://www.gesetze-im-internet.de/bgb/__356a.html) covers withdrawal). Exceptions and pro-rata: [eu.md](legal/eu.md#consumers-withdrawal-for-digital-content-and-services).

**Build one strict flow for everyone:**

1. Next to the pay button: price, billing period, first charge date, renewal, how to cancel. In the EU the button must say "order with obligation to pay" or equally clear words, or the consumer isn't bound ([Art. 8(2)](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02011L0083-20260927)).
2. A separate, unticked consent for renewal. Store what was shown.
3. A reminder before every trial conversion, every annual renewal and every price rise.
4. Settings, Billing, Cancel, Confirm. No call, no chat, no compulsory survey. Keep "Cancel now" visible beside any retention offer.
5. An immediate email with the end date and any refund.

Illustrative SQL (not covered by this repo's tests):

```sql
create table subscription_consents (
  id              bigint generated always as identity primary key,
  user_id         uuid not null,
  subscription_id text not null,
  shown_text      text not null,          -- exact renewal terms on screen
  terms_version   text not null,
  price_minor     integer not null check (price_minor >= 0),
  currency        text not null,
  consented_at    timestamptz not null default now()
);
```

Log every notice sent the same way, with a unique key per subscription, kind and period so a retry can't send twice. Add access rules before you use the table ([chapter 15](15-supabase.md)).

### Reviews and testimonials

- **US:** [16 CFR Part 465](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-465) bans fake or AI-invented reviewers, paying for a particular sentiment, undisclosed reviews by managers, staff or relatives, hiding bad reviews while implying you show them all, and buying fake followers. The maximum is **$53,088 per violation**. The FTC [kept the 2025 amounts for 2026](https://www.govinfo.gov/content/pkg/FR-2026-09-15/html/2026-18853.htm).
- **EU:** [UCPD Annex I](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02005L0029-20260927) points 23b and 23c ban false reviews, and ban saying reviews come from real customers unless you take reasonable steps to check.
- **UK:** [DMCC Schedule 20](https://www.legislation.gov.uk/ukpga/2024/13/schedule/20) also bans hiding that a review was incentivised, and publishing reviews without reasonable steps against fakes. The CMA can fine up to £300,000 or 10% of worldwide turnover, whichever is higher ([s. 182](https://www.legislation.gov.uk/ukpga/2024/13/section/182)).

Before launch, delete the template's sample testimonials, logos and "trusted by 10,000 teams". Later, keep written permission and the original message for each quote.

### Dark patterns

- **EU:** Article 25 of the [Digital Services Act](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2065) is often quoted at every website. It covers only **online platforms** (they host and publish users' content), exempts micro and small enterprises (Art. 19), and steps aside where the UCPD or GDPR applies. For a normal SaaS those two do the work, whatever your size.
- **Next:** the Commission proposed a **Digital Fairness Act** on 11 November 2026. It would replace the UCPD, list always-banned dark patterns, and cover trials, renewals and cancellation. It is a proposal, not law ([European Parliament](https://www.europarl.europa.eu/legislative-train/package-consumer-protection/file-digital-fairness-act)).
- **US:** the FTC uses Section 5 and ROSCA. The Amazon order bans a decline button reading "No, I don't want Free Shipping".

Test each screen: is "no" as visible as "yes"? Is anything that costs money or shares data pre-selected?

### Prices, fees and discounts

- **Show the total first.** The EU requires the total price including taxes, and total costs per billing period for subscriptions ([Art. 6(1)(e)](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02011L0083-20260927)). The UK bans adding mandatory charges later ([CMA207](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207/unfair-commercial-practices)). California requires every mandatory fee in the listed consumer price, except certain government taxes and shipping ([SB 478](https://oag.ca.gov/hiddenfees)). The FTC's own fee rule covers only live-event tickets and short-term lodging ([16 CFR 464](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-464)).
- **"€8 a month, billed yearly"** needs the €96 next to it, just as easy to read.
- **Discounts:** for goods in the EU, the "was" price is the lowest of at least the previous 30 days ([Directive 98/6/EC, Art. 6a](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:01998L0006-20220528)). Follow it for software too.
- **Fake urgency** is on the EU and UK blacklists.

### Claims, including AI claims

Have the proof before you publish the claim. For "99% accurate" or "saves 10 hours a week", keep a dated file with the test, sample and result, or delete the claim. The FTC's March 2026 case against Air AI was about earnings and refund promises: an $18 million judgment, largely suspended for inability to pay ([FTC](https://www.ftc.gov/news-events/news/press-releases/2026/03/air-ai-its-owners-will-be-banned-marketing-business-opportunities-settle-ftc-charges-company-misled)). "GDPR compliant" and "bank-grade" are claims too. More in [us.md](legal/us.md#ftc-honest-claims-including-about-ai).

### Chatbots

**You own what the bot says.** In *Moffatt v. Air Canada*, 2024 BCCRT 149, a Canadian small-claims tribunal found negligent misrepresentation. The total was **CA$812.02**: CA$650.88 damages, the rest interest and fees ([The Register](https://www.theregister.com/2024/02/15/air_canada_chatbot_fine/); [decision](https://decisions.civilresolutionbc.ca/crt/crtd/en/item/525448/index.do)). It isn't binding elsewhere. For prices, refunds and eligibility, let the bot quote and link the policy page, never compose. See [AI chat threats](feature-threats/ai-chat.md).

**Say it is AI.** Since 2 August 2026 the EU AI Act requires providers to make this clear unless it is obvious (Art. 50(1), details in [eu.md](legal/eu.md#ai-act-transparency-for-chatbots-and-generated-content)). Put it in the first message.

**California SB 243** covers *companion* chatbots: systems that can meet a user's social needs and sustain a relationship across conversations. A bot used only for customer service or business purposes is excluded, as are some game characters and voice speakers. Covered operators need a published self-harm protocol that refers users to crisis services. Someone injured by a violation can claim the greater of actual damages or $1,000 per violation, plus legal fees ([Senate analysis](https://sjud.senate.ca.gov/system/files/2026-04/sb-1119-padilla-sjud-analysis.pdf), section "Existing law"). SB 1119, [signed 10 September 2026](https://www.gov.ca.gov/2026/09/10/governor-newsom-signs-the-strongest-child-safety-chatbot-and-social-media-laws-in-the-nation/), adds child-safety duties from 2027. If your bot has a persona and memory, get advice first.

**An ordinary support bot** is probably outside that law, but people in crisis will still type into it. The minimum we recommend:

1. Detect the topic in every message, not only the first, and err towards showing help.
2. Stop the sales or support script. Reply with fixed text a person approved, not generated text.
3. Give a real contact: in the US and its territories [988](https://988lifeline.org/get-help/) by call, text or chat; elsewhere the local emergency number and [findahelpline.com](https://findahelpline.com/).
4. Offer a human if you have one, and say honestly if nobody is watching.
5. Don't diagnose, promise confidentiality or close the chat. Limit who can read the log: treat it as health data.

Example: "I'm an automated assistant. If you might be in danger, call your local emergency number now. In the US, call or text 988. Elsewhere, findahelpline.com lists free helplines."

### Faces, voices and fingerprints

- **Illinois BIPA** needs written notice and a written release before collection. Damages are $1,000 for negligent and $5,000 for intentional or reckless violations. An August 2024 amendment allows at most one recovery per person for repeated scans by the same method, and in April 2026 the Seventh Circuit applied it to pending cases ([Clay v. Union Pacific](https://www.govinfo.gov/content/pkg/USCOURTS-ca7-25-02185/pdf/USCOURTS-ca7-25-02185-0.pdf)).
- **GDPR Art. 9:** biometric data used to identify someone is banned by default. Explicit consent is the usual exception ([text](https://eur-lex.europa.eu/eli/reg/2016/679/oj)).
- **Product choice:** use passkeys. The face or fingerprint stays on the user's device and you never receive it.

### Texts and marketing email

- **US texts:** $500 per violation, up to three times that if wilful or knowing ([47 U.S.C. 227](https://www.law.cornell.edu/uscode/text/47/227)). It targets autodialed and prerecorded messages and do-not-call breaches, not every text. Since 25 November 2026 an opt-out from an *informational* message may be limited to that category ([FCC](https://www.govinfo.gov/content/pkg/FR-2026-10-26/html/2026-21821.htm)). Treating STOP as stop everything is safer.
- **US email:** no prior consent needed, but honest headers and subject, a postal address, and opt-outs honoured within 10 business days. B2B is included. Up to $53,088 per email ([FTC](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)).
- **EU and UK email:** consent first for individuals, with a narrow exception for your own customers and similar products if they could refuse at collection and in every message ([ePrivacy Art. 13](https://eur-lex.europa.eu/eli/dir/2002/58/oj), [PECR reg. 22](https://www.legislation.gov.uk/uksi/2003/2426/regulation/22)).

### Children

COPPA covers services directed at under-13s, and general services that *know* they collect a child's data, including foreign ones aimed at US children. The maximum is $53,088 per violation ([FTC FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)). HyperBeard's problem was not a sign-up form: ad networks in its kids' apps collected persistent identifiers ([FTC, 2020](https://www.ftc.gov/news-events/news/press-releases/2020/06/developer-apps-popular-children-agrees-settle-ftc-allegations-it-illegally-collected-kids-data)). EU consent ages are in [chapter 17](17-privacy-policy-and-terms.md).

### Images, fonts and copyright

- US statutory damages run from $750 to $30,000 per work, up to $150,000 if wilful ([17 U.S.C. 504](https://www.law.cornell.edu/uscode/text/17/504)). Record the source and licence of every image.
- A desktop font licence may not cover web use. Read it, then self-host ([fonts and embeds](privacy-by-default-providers.md#10-fonts-cdns-and-embeds)).
- If users upload content, the US safe harbour needs a registered agent and a working takedown process ([17 U.S.C. 512](https://www.law.cornell.edu/uscode/text/17/512)).

### Say who you are

EU providers must show their name, geographic address, a direct email, trade-register number if registered, and VAT number if applicable, easily and permanently accessible ([Directive 2000/31/EC, Art. 5](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32000L0031)). A contact form alone is not enough. B2B sites and sole traders are covered.

## Popular claims checked

Most of these quote a **maximum**, or multiply it by users when the law doesn't.

| Claim | Verdict | What the source says |
|---|---|---|
| No privacy policy costs $2,500 per download or user | **Misleading** | California *asked* for $2,500 per violation in 2012 ([complaint](https://www.oag.ca.gov/system/files/attachments/press_releases/Delta%20Complaint_0.pdf)), and **lost**: dismissed with prejudice, affirmed 25 May 2016, because federal airline law pre-empted the case ([opinion](https://www.courts.ca.gov/opinions/archive/A139238.PDF)). Non-airlines can't use that defence. The posting duty is breached only 30 days after notice |
| Policy doesn't disclose collection: $8,000 per user | **Misleading** | Close to the CCPA maximum for an *intentional* violation, $7,988 (2026), $8,547 from 1 January 2027 ([CPPA](https://www.cppa.ca.gov/regulations/cpi_adjustment.html)). Imposed by the state, per violation, only on businesses over the [thresholds](legal/us.md#privacy-contracts) |
| Uploads you promised to delete: $750 per user | **Wrong trigger** | $750 was the old top of CCPA **breach** damages. Keeping files isn't a breach by itself. A false deletion promise is deceptive under FTC Act s. 5, and a GDPR problem |
| Public storage buckets: $600 per user | **Unverified** | We found no law with this figure. The CCPA breach range below is the nearest |
| No row level security: up to $799 per user | **Partly true** | $107 to $799 per consumer per incident, or actual damages; **$114 to $855 from 1 January 2027** ([CPPA](https://www.cppa.ca.gov/regulations/cpi_adjustment.html)). Needs a covered business, certain unencrypted data or email plus password, actual theft or disclosure, and unreasonable security ([1798.150](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf)). Missing RLS alone doesn't trigger it |
| Fake testimonials: $53,000 | **True as a maximum** | $53,088 per violation ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/12/ftc-warns-10-companies-about-possible-violations-agencys-new-consumer-review-rule)) |
| Hard to cancel: $12,000 per violation | **Unverified** | No matching statute found. New York State: capped at $100 to $1,000 ([GBL 527-a](https://www.nysenate.gov/legislation/laws/GBS/527-A)). ROSCA: up to $53,088 ([16 CFR 1.98](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-A/part-1/subpart-L/section-1.98)) |
| Auto-charge without a reminder: every dollar refunded | **Overstated** | No general rule. In California, *products* sent without consent are a gift (s. 17603, [analysis](https://apcp.assembly.ca.gov/system/files/2024-04/ab-2863-schiavo-apcp-analysis.pdf)). Settlements often include refunds. In the UK, from January 2027, a missed reminder lets the consumer cancel ([s. 263](https://www.legislation.gov.uk/ukpga/2024/13/part/4/chapter/2)) |
| Chatbot without a self-harm response: $1,000 per violation | **True for companion bots only** | California SB 243, and the person must have been injured. Support-only bots are excluded |
| $500 per text, $1,500 if wilful | **True, with limits** | Trebling is at the court's discretion, and the TCPA doesn't cover every text |
| HyperBeard paid $150,000; COPPA is up to $53,088 | **True** | The full penalty was $4 million, suspended because it couldn't pay |
| Google Fonts: €100 | **True, but dated** | One Munich ruling, 20 January 2022 (3 O 17493/20). See below |
| BIPA: $1,000 or $5,000 per person | **True since 2024** | Illinois only. The court has discretion |
| Air Canada: CA$812 | **True** | CA$812.02 in total |

**Google Fonts since 2022.** One group sent over 100,000 demand letters for €170 each. Germany's Federal Court of Justice referred that case to the EU Court on 28 August 2025 ([VI ZR 258/24](https://curia.europa.eu/site/upload/docs/application/pdf/2026-02/vi_zr_258-24.pdf)). On 5 November 2026 the Advocate General proposed no damages for someone who deliberately and automatically provokes the breach, but accepted that a passed-on IP address can be personal data ([C-654/25](https://eur-lex.europa.eu/legal-content/DE/TXT/HTML/?uri=CELEX:62025CC0654)). That opinion isn't binding and we found no judgment yet. In an access-request case the Court held that claimants must prove real damage, and get nothing if their own conduct decisively caused it ([C-526/24](https://curia.europa.eu/site/upload/docs/application/pdf/2026-03/cp260038en.pdf)). Self-hosting avoids the question.

## Common mistakes

- Reading "the FTC rule was struck down" as "cancellation can be hard".
- Building the EU withdrawal button and calling it a cancel button, or the reverse.
- Trusting the payment provider's portal without checking that cancel, reminders and wording are switched on.

## What to do in the product, not only in the paperwork

| Risk | In the product | Proof to keep |
|---|---|---|
| Renewal and trials | Terms beside the button, separate consent, reminder jobs | Consent row, sent notices |
| Cancellation | Self-serve in settings, two clicks, instant email | An end-to-end test that signs up and cancels |
| EU withdrawal | Labelled function, confirm step, receipt with time | Withdrawal log, refund record |
| Prices | One total computed on the server, shown from the first screen | Price history with dates |
| Reviews | "Verified" only when linked to an order; publish all sentiment | Order link, permission, incentive flag |
| Claims | No claim merged without a proof link | Dated test file |
| Chatbot | AI label, policy answers by link, fixed crisis reply | Test prompts run at each release |
| Deletion promises | Deletion job that also clears storage | Job log ([retention](10-privacy-and-gdpr.md#retention-you-actually-enforce)) |
| Breach damages | RLS, private buckets, encryption | Access tests with two users ([chapter 15](15-supabase.md)) |
| Texts and email | Consent per channel, one global stop list checked at send | Wording, time and source of consent |
| Images, fonts, identity | Licensed assets folder, self-hosted fonts, company page in the footer | Licence list |
| Children | No ad or tracking SDK in anything children may use | SDK list per release |

## Checklist

- [ ] Price, period, first charge and renewal sit next to the pay button; consent is stored
- [ ] Online sign-ups can cancel online without talking to anyone
- [ ] EU withdrawal function and German cancellation button work, with receipts
- [ ] Trial, renewal, annual and price-change notices are sent and logged; UK contracts from 1 January 2027 also get cooling-off notices
- [ ] Every testimonial, logo, count, discount and timer is real and documented
- [ ] No mandatory fee appears after the first price
- [ ] The bot says it is AI, links to policy, and has a tested crisis reply
- [ ] No biometric data reaches your servers without legal advice
- [ ] Marketing texts and emails check consent and the stop list at send time
- [ ] Business identity is linked in the footer; every image and font has a recorded licence

## Sources

Linked where used. Main texts: [ROSCA](https://www.law.cornell.edu/uscode/text/15/8403) · [16 CFR 465](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-465) · [CCPA](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf) · [Consumer Rights Directive](https://eur-lex.europa.eu/eli/dir/2011/83/oj) · [UCPD](https://eur-lex.europa.eu/eli/dir/2005/29/oj) · [DMCC Act 2024](https://www.legislation.gov.uk/ukpga/2024/13/contents). The Air Canada figures come from press coverage and the California renewal and chatbot rules from official state summaries, because the original texts couldn't be opened during the check. Checked 2026-12-29.

---

[← Billing and subscriptions](33-billing-and-subscriptions.md) · [Contents](../README.md#contents) · [From idea to paying users →](35-from-idea-to-paying-users.md)
