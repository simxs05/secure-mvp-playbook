# Terms for SaaS: ToS vs MSA vs click-wrap

> **Not legal advice.** Consumer terms and privacy policy are in [chapter 17](../17-privacy-policy-and-terms.md); the template is [`templates/terms-of-use.md`](../../templates/terms-of-use.md).

## Which document

| Situation | Document | Signed how |
|---|---|---|
| Self-serve product, anyone can sign up | **Terms of service** (consumer-safe if consumers can sign up) | Click-wrap at sign-up |
| Self-serve product for businesses only | **Online B2B terms** (an MSA in web form) + an online **DPA** | Click-wrap by an authorised user; the DPA incorporated by reference |
| Sales-led deals | **MSA + order form** (the order form plays the SOW's role) + DPA | Signed by both, usually electronically |
| Custom project for one client | **MSA + SOW + DPA** ([MSA](msa.md)) | Signed by both |

Big customers will ask to sign their own paper or redline yours. Small customers will accept your online terms. Keep one set of online terms and accept negotiated MSAs only above a deal size where the legal review is worth it.

## B2B vs consumer

Against **consumers** in the EU, unfair terms are not binding (Directive 93/13/EEC), consumers keep their own country's mandatory protections whatever law you choose, and distance contracts carry a 14-day withdrawal right with specific rules for digital services ([chapter 17](../17-privacy-policy-and-terms.md#part-2-the-terms-of-use)). Those rules don't apply to **business** customers, where national contract law and the negotiated terms govern. If your product is B2B only, say so, require a business name at sign-up, and don't sell to consumers by accident.

## Making online terms binding

The same rule applies to B2B and consumer terms: the user must have **reasonable notice** of the terms and must **clearly agree**.

- **Click-wrap:** an unticked checkbox or a button that says "By creating an account you agree to the [Terms]" right next to it, with the link visible. Courts generally enforce this.
- **Browsewrap** (terms only behind a footer link, "by using this site you agree"): often unenforceable in US courts (*Nguyen v. Barnes & Noble*, 9th Cir. 2014); even sign-up flows can fail if the notice isn't conspicuous (*Berman v. Freedom Financial*, 9th Cir. 2022). Details and citations: [chapter 17](../17-privacy-policy-and-terms.md#making-terms-binding).
- **Record assent:** user id, terms version, timestamp, IP or session id. Store it like an audit event ([chapter 22](../22-advanced-techniques.md)), because you will need it in a dispute.
- **Changes:** notify material changes in advance, keep old versions, and re-collect assent for material changes where you can. Unilateral change without notice is on the EU list of terms that may be unfair to consumers.

## What B2B SaaS terms cover

Most of the [MSA clauses](msa.md#the-clauses-in-order) apply. The SaaS-specific ones:

- **Subscription and licence:** a right to access and use the service, not ownership; seat or usage limits; what happens on overage.
- **Customer data:** the customer owns it; you process it under the DPA; you may use aggregated, de-identified usage data to run and improve the service if you say so; whether customer content may be used to train models (say no by default, or make it an explicit opt-in).
- **Acceptable use:** no attacks, no unlawful content, no reselling, no use to send spam; your right to suspend for abuse with notice.
- **Availability and support:** if you offer an SLA, define uptime, exclusions (maintenance, third-party outages, customer causes) and the remedy (service credits as the sole remedy is common). If not, say the service is provided without an uptime commitment.
- **Security:** a pointer to your security page and TOMs; breach notice through the DPA.
- **Suspension and termination:** for non-payment and abuse; data export window after termination (30 days is common), then deletion.
- **Fees and renewal:** auto-renewal stated plainly, with how to cancel; price changes on renewal with notice. US states have their own auto-renewal laws for consumers; another reason to keep B2B and consumer flows apart.
- **Liability:** cap tied to fees paid in the previous 12 months is common in SaaS; carve-outs the law requires.

## The online DPA

Offer a DPA that customers accept with the terms (incorporated by reference) and a countersigned PDF for those who need a signature. Publish the [sub-processor list](subprocessors-and-transfers.md) with a change-notice subscription. Keep both versioned.

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
