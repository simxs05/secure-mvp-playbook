# 17 · Writing the privacy policy and terms

Most small products copy a privacy policy from a generator and a terms page from a competitor. Both are then wrong in ways that matter: they list cookies you don't set, omit processors you do use, claim legal bases that don't apply, and contain terms that are unenforceable against consumers. This chapter is a method for writing both pages **from your own system**, checked against the primary sources. It is engineering guidance, not legal advice: for anything high-risk, have a lawyer review the final text.

Tools and templates: [`examples/privacy-audit`](../examples/privacy-audit) (finds what your site really does), [`tools/privacy-docs`](../tools/privacy-docs) (record of processing and data-flow diagram from your inventory and schema), [privacy law deltas outside the EU](privacy-jurisdictions.md), [`templates/privacy-policy.md`](../templates/privacy-policy.md), [`templates/terms-of-use.md`](../templates/terms-of-use.md).

## Part 1: The privacy policy

### Step 1. Inventory what really happens (before you write a word)

A policy must describe reality, so measure reality first.

1. **Run the audit** against production and a signed-in page: `node examples/privacy-audit/audit.mjs https://your-site.com`. It lists every cookie (first/third party, expiry), every `localStorage`/`sessionStorage` key, and **every third-party host the page contacted**. Each of those hosts receives the visitor's IP address: font CDNs, video thumbnails, analytics, chat widgets, maps.
2. **Read your schema.** For each table: which personal data, why, how long, who can read it.
3. **List your processors:** hosting, database, email delivery, analytics, error tracking, AI providers, payment. For each: what data, which country, and whether you have a data processing agreement (GDPR Art. 28 requires one).
4. **List every form** and what it collects, marking each field required or optional.

### Step 2. Map every purpose to exactly one legal basis

GDPR Art. 6(1) gives six bases. Pick **one per purpose**, not a list of all six, and not "consent" by default.

| Purpose (typical MVP) | Usual basis | Note |
|---|---|---|
| Running the account / service the user signed up for | Contract, Art. 6(1)(b) | Only what's necessary for the service |
| Newsletter, marketing email | Consent, Art. 6(1)(a) | Freely given, specific, withdrawable as easily as given (Art. 7(3)); keep proof (Art. 7(1)) |
| Security, abuse prevention, bot checks | Legitimate interest, Art. 6(1)(f) | Must tell people they can **object** (Art. 21(4)) |
| Cookieless, aggregate analytics | Legitimate interest | Tracking cookies/pixels need consent instead (see Step 4). Cookieless is not automatically consent-free: ePrivacy Art. 5(3) can still apply, and exemptions differ by country ([chapter 35](35-from-idea-to-paying-users.md#analytics-tools-and-eu-consent)) |
| Invoices, tax records | Legal obligation, Art. 6(1)(c) | Keep for the statutory period |
| Keeping a suppression list after unsubscribe | Legal obligation / legitimate interest | So you can prove consent history and never mail them again |

Children: if you rely on consent for an online service offered to children, Art. 8 sets 16 as the default age, and Member States may lower it to 13. Greece uses 15 (Law 4624/2019 Art. 21). If your audience is general, say who the service is for and how younger users are handled.

### Step 3. Write the Art. 13 contents, in plain language

Art. 13 lists what you must tell people when you collect their data. Use it as the skeleton:

1. **Who you are:** the controller's legal name, address and contact. A DPO contact if you have one.
2. **What you collect and why:** one block per purpose, each with its legal basis and, for legitimate interests, what the interest is.
3. **Required vs optional:** which data is needed and what happens if it's not given.
4. **Recipients:** WP260 (the transparency guidelines endorsed by the EDPB) says naming recipients is the default. If you use categories, make them specific: type, sector and location, e.g. *"email delivery provider, USA"*, never just *"partners"*. Offer the names on request.
5. **Transfers outside the EU:** the mechanism (adequacy decision such as the EU-US Data Privacy Framework of 10 July 2023, which covers only certified US companies, or Standard Contractual Clauses 2021/914) and how to get a copy of the safeguards.
6. **Retention:** a period or the criteria for each kind of data. *"As long as necessary"* on its own fails the transparency guidelines.
7. **Rights:** access, rectification, erasure, restriction, portability, objection, withdrawing consent, and **the right to complain to a supervisory authority** (in Greece, the HDPA). Say how to exercise them and that you answer within **one month** (Art. 12(3); extendable by two months for complex cases if you explain why within the first month).
8. **Automated decisions and profiling:** say whether there are any.
9. **Date of the last update.**

If you get personal data from somewhere other than the person (an enrichment provider, a list, an import), Art. 14 applies: also state the categories of data and the source, and inform people within one month.

**Writing rules (from WP260):**

- Concise and specific. Avoid *"may"*, *"might"*, *"some"*, *"often"*, *"possible"*: they're named as poor practice.
- **Layered:** a short "In short" summary first, then the detail. People read the summary; regulators read the detail.
- In the language of your audience. Linked from every page and every form that collects data.

### Step 4. Cookies and device storage

The ePrivacy Directive Art. 5(3) needs **consent for storing or reading anything on the user's device**: cookies, `localStorage`, pixels, fingerprinting-like techniques. The EDPB's Guidelines 2/2023 (v2.0, October 2024) confirm the scope includes pixels, link tracking and local storage. Two exemptions: the storage is needed to transmit the communication, or it is **strictly necessary** for a service the user explicitly asked for (security cookies, a shopping cart, a preference the user set). In Greece, Law 3471/2006 Art. 4(5).

So:

- **No banner is needed if everything is strictly necessary.** Then don't add one for show. Describe each item anyway, with its lifetime.
- **If you do need consent:** nothing non-essential loads before consent; **"Reject all" is as easy as "Accept all"** on the first layer (CNIL; the EDPB cookie-banner taskforce report of January 2023); no pre-ticked boxes; no colour tricks; no "legitimate interest" toggles for cookies; and withdrawing is as easy as accepting.
- **No cookie walls** and no bundling consent with the terms: consent that's a condition of access is not freely given (EDPB Guidelines 05/2020 on consent). Scrolling is not consent.
- Self-host fonts and scripts where you can. A Munich court (LG München I, 3 O 17493/20, 20 Jan 2022) awarded damages for loading Google Fonts from Google's servers without consent. It's one regional ruling, but it triggered thousands of warning letters. The mass claims are now before the EU Court ([chapter 34](34-consumer-law-and-honest-ux.md#popular-claims-checked)).

Keep a cookie table in the policy: **name or description, purpose, first/third party, lifetime, strictly necessary or consent.** Re-run the audit before every release; if the table changes, the policy changes.

### Step 5. Describe security honestly, not in detail

Say what you protect and how in general terms (encryption, access control, backups, breach notification within 72 hours to the authority where required, Art. 33). Don't publish your exact rate limits, bot rules, or the configuration of each control: the policy needs to be transparent about **data**, not about your defences.

### Step 6. US visitors

- **CCPA/CPRA** applies to businesses above thresholds (annual gross revenue above $26,625,000 in 2025, rising to $28,488,750 from 1 January 2027; or buying, selling or sharing personal information of 100,000+ California consumers or households; or 50%+ of revenue from selling/sharing it). Most MVPs are below them. If you're covered: the policy needs the CCPA disclosures and must be updated at least every 12 months.
- **COPPA** applies if the service is directed at children under 13 or you knowingly collect their data. If you don't intend to serve them, say so and act on it.

## Part 2: The terms of use

### What terms are for

Terms set the rules of using your product, allocate risk, and protect your content. Against **consumers** in the EU, the Unfair Contract Terms Directive 93/13/EEC limits what you can do: a non-negotiated term that causes a significant imbalance to the consumer's detriment is **not binding** (Art. 3, 6), terms must be **plain and intelligible**, and ambiguity is read in the consumer's favour (Art. 5).

### Sections that earn their place

1. **Who you are and what the service is.** One paragraph.
2. **Accounts and acceptable use.** No abuse, no attacks, no scraping at scale, no signing up other people. Keep it concrete.
3. **Content and intellectual property.** What's yours, what the user keeps, the licence you need to run the service (e.g. to store and display their uploads), and how quoting/linking is allowed.
4. **Not advice.** If your content could be mistaken for professional advice (health, legal, finance), say it isn't.
5. **Payments, if any.** Price, billing, renewal, cancellation, refunds. For EU consumers, distance contracts carry a **14-day withdrawal right** (Consumer Rights Directive 2011/83/EU, Art. 9). Digital content loses it only with the consumer's express consent and acknowledgement before delivery starts; a **digital service** (e.g. a SaaS subscription) keeps it, with pro-rata payment if the user asked you to start early. If payments happen on another platform, say so and point to its terms.
6. **User content, if you host any.** The Digital Services Act (Reg. 2022/2065) Art. 14 requires **every** intermediary service, however small, to explain in clear language any restrictions on what users can post and how you moderate it.
7. **Availability and liability, within the law.** You can't exclude liability for death or personal injury or for intent and gross negligence against consumers (93/13 Annex 1(a), plus national law). Write *"to the extent permitted by law"*, not *"we are not liable for anything"*.
8. **Changes.** Notify users of material changes in advance and keep the old version available. *"We can change these terms at any time without notice"* is on the 93/13 indicative list of unfair terms (Annex 1(j)).
9. **Governing law and disputes.** You may choose your law, but EU consumers keep the protection of their own country's mandatory rules. **Remove the old EU ODR platform link**: the platform was discontinued in 2025 (Reg. 2024/3228).
10. **Severability and contact.**

### Making terms binding

For terms that must bind (paid plans, accounts), make assent explicit: an unticked checkbox or a button that says *"By creating an account you agree to the Terms"* right next to a visible link. Terms that sit only behind a footer link ("browsewrap") are often unenforceable in US courts (Nguyen v. Barnes & Noble, 9th Cir. 2014). Even a sign-up flow can fail if the notice isn't conspicuous and the action doesn't clearly signal agreement (Berman v. Freedom Financial, 9th Cir. 2022). Log the version accepted and when.

### Terms to delete if you copied them

- Indemnities requiring consumers to pay your legal costs.
- Total exclusions of liability.
- *"By visiting this site you accept these terms"* as the basis for processing personal data. Terms are not a legal basis for marketing or tracking.
- References to repealed law (Directive 95/46/EC, the ODR platform).

## Part 3: Process

- **Version and date both pages,** keep old versions, and announce material changes.
- **Owner per page:** someone checks them at every release that adds a form, a processor, a cookie or a new purpose.
- **Records of processing (Art. 30):** the under-250-staff exemption doesn't apply to processing that isn't occasional, so a SaaS should keep a short record anyway. Your inventory from Step 1 *is* that record.
- **Fines** scale to €20M or 4% of worldwide turnover for the most serious breaches (Art. 83(5)); €10M or 2% for things like missing processor contracts or records (Art. 83(4)). Small companies are rarely fined at that level, but complaints and warning letters are common, and a bad policy is the easiest thing to complain about.

## Checklist

- [ ] Privacy audit run on production; cookie table and third-party list match it
- [ ] One legal basis per purpose; right to object stated for legitimate interests
- [ ] All Art. 13 items present; recipients named or specifically categorised; retention per data type
- [ ] Rights, one-month response time and the supervisory authority named
- [ ] No non-essential storage before consent; reject as easy as accept; no cookie walls
- [ ] Fonts and scripts self-hosted where possible
- [ ] Terms: plain language, no blanket liability exclusion, change notice, consumer law respected, no ODR link
- [ ] Explicit assent for binding terms; version and acceptance logged
- [ ] Both pages dated, versioned and reviewed at every release that changes data flows

## Sources

GDPR, Regulation (EU) 2016/679 (Arts. 6–8, 12–14, 21, 27, 28, 30, 33, 83) · ePrivacy Directive 2002/58/EC Art. 5(3) · [EDPB Guidelines 2/2023 on the technical scope of Art. 5(3), v2.0](https://edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf) · Article 29 WP, Guidelines on transparency (WP260 rev.01) · EDPB Guidelines 05/2020 on consent · EDPB Cookie Banner Taskforce report (January 2023) · Commission Decision (EU) 2023/1795 (EU-US DPF) · Decision (EU) 2021/914 (SCCs) · Directive 93/13/EEC · Directive 2011/83/EU · Regulation (EU) 2022/2065 (DSA) · Regulation (EU) 2024/3228 · Greek Law 4624/2019 Art. 21 and Law 3471/2006 Art. 4(5) · LG München I, 3 O 17493/20 · [CPPA monetary threshold adjustment](https://www.cppa.ca.gov/regulations/cpi_adjustment.html) · 16 CFR Part 312 (COPPA) · Nguyen v. Barnes & Noble, 763 F.3d 1171 (9th Cir. 2014) · [Berman v. Freedom Financial, 30 F.4th 849 (9th Cir. 2022)](https://www.govinfo.gov/content/pkg/USCOURTS-ca9-20-16900/pdf/USCOURTS-ca9-20-16900-0.pdf)

---

[← Vercel and Next.js](16-vercel.md) · [Contents](../README.md#contents) · [Domains, DNS and email →](18-domains-dns-and-email.md)
