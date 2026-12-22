# 10 · Privacy by design: GDPR in your code and data

Practical engineering notes for products serving people in the EU. Not legal advice; have a lawyer review the final policy.

This chapter is about what your **system** does with personal data. For writing the privacy policy and terms pages users read, see [chapter 17](17-privacy-policy-and-terms.md).

In this repo: users outside the EU, see [privacy law deltas](privacy-jurisdictions.md) (UK, California and other US states, Brazil, India, Canada, Switzerland); provider-by-provider settings, comparison tables and a minimum privacy-safe stack in [privacy-by-default providers](privacy-by-default-providers.md); a generated data-flow diagram and record of processing in [`docs/privacy-generated/`](privacy-generated/) ([`tools/privacy-docs`](../tools/privacy-docs), drift-checked in CI); the daily retention job with proof in the audit log in [`examples/worker`](../examples/worker/README.md#proof-that-retention-ran).

## What goes wrong

- The privacy policy, copied from a template, mentions cookies and processors you don't use and misses the ones you do.
- A cookie banner appears for analytics that did not need cookies at all, or is missing for cookies that did.
- Google Fonts are loaded from Google's servers, sending every visitor's IP address to the US. A Munich court awarded damages for exactly this in 2022 (LG München I, 3 O 17493/20).
- Old leads, test data and unconfirmed sign-ups stay in the database forever.

## The decisions

### Collect less

Email required, name optional, nothing else unless a feature needs it. Every field you don't collect is a field you can't leak and don't have to explain.

### Cookies: only what is strictly necessary

Under the ePrivacy rules (in Greece, Law 3471/2006 Art. 4(5)), cookies that are strictly necessary for security or for a service the user asked for do not need consent. Analytics and advertising cookies do.

- Use cookieless analytics where possible.
- Security cookies set by your edge provider (bot management) are strictly necessary; list them anyway.
- A preference such as "don't show the newsletter popup again" can live in `localStorage` on the device; say so in the policy.
- If you have nothing that needs consent, you need no banner. Don't add one for show.

### If you need non-essential cookies

Sometimes you really do need an analytics or ads tag that sets cookies or reads the device. Then the tag must not run until the visitor opts in (ePrivacy Directive Art. 5(3)), and the banner must not push them towards "yes". The [consent example](../examples/consent/README.md) is plain HTML and a small dependency-free module, tested in a real browser:

- Tags are written as `<script type="text/plain" data-consent="analytics">` placeholders, so nothing optional loads before consent.
- "Reject all" sits next to "Accept all" on the first layer, with the same size, weight and colours, one click each. The CNIL says refusing must be as easy as accepting; the ICO asks for an equally prominent "reject all".
- Categories start unticked, with no "legitimate interest" switches. Pre-ticked boxes are not valid consent (EDPB Guidelines 05/2020, CJEU *Planet49*).
- The choice is stored first party with a timestamp and policy version; a new version asks again.
- A "Cookie settings" link on every page makes withdrawing as easy as consenting.
- Global Privacy Control is treated as "Reject all".

Avoid the deceptive patterns the EDPB describes in [Guidelines 03/2022](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-032022-deceptive-design-patterns-social-media_en) (written for social media, but they read straight onto banners): a grey "reject" next to a bright "accept", reject hidden on a second screen, or wording that guilt-trips. Then run the [privacy audit](../examples/privacy-audit) with `--crawl` (and `--login` for signed-in pages) before and after accepting, to check that nothing loads early on any page.

### Self-host fonts and scripts

It removes a third-party data transfer and keeps your CSP short ([chapter 05](05-csrf-and-headers.md)).

### Write the policy from the system

Use the [outline](../templates/privacy-policy.md). For each table and each integration, write: what, why, legal basis, how long, who processes it, where. Name processors by category and country, give names on request, and have a data-processing agreement with each.

### Retention you actually enforce

| Data | Example retention |
|---|---|
| Unconfirmed sign-ups | 7 days, then deleted |
| Unsubscribed contacts | Kept only on the suppression list (hashed if you can) |
| Audit log | 12 months |
| Backups | Rolling 30 to 90 days |

Implement deletion as a scheduled job, not a promise.

### Why the suppression list survives an unsubscribe

Deleting someone who unsubscribed sounds like the privacy-friendly choice, but it is the mistake: once the address is gone, nothing stops a re-import, a list purchase or a second sign-up form from mailing them again. The ICO gives exactly this example and says to suppress rather than delete ([Respect people's preferences](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/direct-marketing-guidance/respect-peoples-preferences/)).

- **Purpose.** One purpose only: never send marketing to this person again. The suppression record is not a marketing list, and you must not use it for anything else (no analytics, no lookalike audiences, no "win-back" mail).
- **Lawful basis.** After an objection to direct marketing the data "shall no longer be processed for such purposes" ([GDPR Art. 21(2) and (3)](https://eur-lex.europa.eu/eli/reg/2016/679/oj)), and email marketing to individuals needs prior consent under the ePrivacy rules (Directive 2002/58/EC, Art. 13; PECR regulation 22 in the UK). Keeping a minimal record is how you honour both. The ICO's view is that the basis for that minimal record is likely legal obligation, **Art. 6(1)(c)**, and that the erasure right would not normally reach it (Art. 17(3)(b)). In the EU, Art. 6(1)(c) needs an obligation in EU or member-state law; where your regulator does not accept the GDPR's own objection right as that obligation, rely on **legitimate interests, Art. 6(1)(f)**: the person's own interest in not being mailed again outweighs the small intrusion of keeping one hashed value. Record which one you use in the record of processing and the privacy policy.
- **What to keep.** The minimum: a hash of the normalised address (for example SHA-256 of the lower-cased, trimmed email, or an HMAC with a secret key if you worry about dictionary attacks on known addresses), the suppression reason (unsubscribed, complained, bounced) and the date. No name, no history, no other fields. The [Worker example](../examples/worker) keeps the plain address with a `status` column instead, because it also needs to show the subscriber state; hashing on unsubscribe is the stricter version, so do that in your own app if you can.
- **Telling people.** Say in the privacy policy that an unsubscribe leaves a suppression record, why, and that an erasure request removes everything else but keeps that record so the request itself keeps working.
- **Retention review.** Suppression records have no fixed end date, because the obligation does not expire while you still send marketing. Review the list once a year: if you stop email marketing altogether, delete it; drop hard-bounce entries for domains that no longer exist if that is your only reason to keep them; and check that nothing but the send path reads the table. Note the review date in the data inventory.

### Don't publish your security tuning

Describe what you protect and that you use reasonable measures. Don't list exact rate limits, bot rules or the name of every security vendor on a public page.

## Common mistakes

- Pre-ticked consent boxes.
- Using the newsletter list for a different purpose than the one people signed up for.
- No process for access and deletion requests (you have one month to answer under GDPR).

## Checklist

- [ ] Data minimised; optional fields really optional
- [ ] Only strictly necessary cookies, or a real consent flow ([example](../examples/consent/README.md): equal reject, nothing before opt-in, easy withdrawal)
- [ ] Fonts and scripts self-hosted
- [ ] Policy written from the schema and integrations; processors and transfers listed
- [ ] Retention enforced by jobs; access and deletion requests handled within a month

---

[← AI features](09-ai-features.md) · [Contents](../README.md#contents) · [Backups and recovery →](11-backups.md)
