# Payments and chargebacks

> **Not legal advice.** Card network rules and processor procedures change; the Stripe details below were checked in December 2026 against Stripe's own docs. Vendors are examples, not endorsements ([DISCLOSURE.md](../../DISCLOSURE.md)). Payment security (hosted checkout, server-side prices, verified webhooks) is in [chapter 19](../19-more-attack-surfaces.md#payments).

A chargeback (Stripe calls it a dispute) is the cardholder asking their bank to reverse a payment. **The card issuer decides**, using the network's rules and the evidence you submit; your contract is part of that evidence, not a veto ([Stripe: how disputes work](https://docs.stripe.com/disputes/how-disputes-work)). For a services business, most disputes are "not as described" or "not received" claims after a relationship goes sour, plus some genuine fraud. Prevention is cheaper than winning.

## Prevention

1. **A recognisable statement descriptor.** The text on the card statement should match the name the client knows you by. Stripe: clear and accurate descriptors "can reduce chargebacks and disputes" ([statement descriptors](https://docs.stripe.com/get-started/account/statement-descriptors)). Many "fraud" disputes are a client who doesn't recognise the charge.
2. **Signed paperwork before work starts:** MSA, SOW with acceptance criteria, DPA if needed ([chapter 29](../29-legal-contracts-for-builders.md)).
3. **Written acceptance.** Send the delivery notice that starts the review period, and keep it ([SOW](sow-and-change-requests.md#acceptance)). Most service disputes are lost because the merchant can't show the client accepted the work.
4. **Invoices that say what they pay for:** the SOW reference, the milestone or month, the service period.
5. **A refund policy** that is written down, linked from the invoice or checkout, and followed. Refunding a disputed amount yourself before a dispute is filed is usually cheaper than fighting one.
6. **Talk first.** An MSA clause asking the client to raise billing problems with you before their bank won't stop a dispute, but answering invoices questions fast does.
7. **3D Secure / Strong Customer Authentication.** For customers in the EEA and UK, SCA is required for most online card payments; let the processor run it. For fraud disputes on a 3DS-authenticated payment, liability "typically shifts" to the issuer, though Stripe says it is never guaranteed and lists exceptions ([Stripe 3DS](https://docs.stripe.com/payments/3d-secure/authentication-flow)).
8. **Recurring charges the client expects:** a reminder before renewal, an easy cancellation path, receipts every time.
9. **Respond to early warnings.** Some issuers send an inquiry before a chargeback; an unanswered inquiry can become a chargeback you can't contest.

## When a dispute arrives

- **Deadline:** Stripe says you typically have 7 to 21 days depending on the network, with the exact date in the Dashboard. You can submit only once and can't edit afterwards; missing the deadline loses the dispute ([Stripe: responding](https://docs.stripe.com/disputes/responding)).
- **Fees:** in the US, Stripe charges a dispute fee that is generally non-refundable, and since June 2025 an additional fee when you counter a dispute, returned if you win ([Stripe, June 2025 dispute pricing](https://support.stripe.com/questions/june-2025-pricing-updates-for-disputes)). Fees differ by country; check your pricing page. Small amounts may not be worth contesting.
- **Format limits:** evidence must be PDF, JPEG or PNG; combined files must be 4.5 MB or less and under 50 pages, and some acquirers set lower page limits ([Stripe best practices](https://docs.stripe.com/disputes/best-practices)). No video or audio. Don't rely on links to documents on other sites; upload the documents themselves.

### The evidence package for a services business

| Evidence | What it shows |
|---|---|
| Signed MSA and SOW, with the relevant clauses highlighted | The client agreed to the scope, price, payment schedule and acceptance process |
| The delivery notice and the end of the review period, or the client's acceptance | The work was delivered and accepted |
| Client messages acknowledging delivery or use ("looks great", questions about using it, requests for changes) | They received and used it |
| Screenshots of the deliverable running in the client's environment, with dates; relevant system logs | Delivery, in a form a reviewer can read in seconds |
| The invoice and payment receipt; later undisputed payments for the same service | Authorisation and an ongoing relationship |
| Your refund policy and where the client saw it | You followed your stated terms |

Write a short, factual cover letter: who the client is, what they bought, when it was delivered and accepted, what they paid before, and a numbered list of the attached evidence. No emotion, no long email threads; highlight the two lines that matter.

### Fraud disputes

For Visa card-absent fraud disputes (reason code 10.4), **Compelling Evidence 3.0** (from April 2023) lets you point to at least two earlier undisputed payments from the same card, 120 to 365 days old, that match on specific data points such as IP address and device, or one of those plus email or account id ([Stripe on CE 3.0](https://support.stripe.com/questions/how-does-stripe-support-visa-compelling-evidence-3-0)). Recording those data points at checkout is what makes this possible.

## Bank transfer for larger invoices

For large B2B invoices, a bank transfer (SEPA in the EU, ACH or wire in the US) avoids card disputes and card fees. Card payments remain convenient for small retainers. Whatever you use, invoice details must match your registered details ([tax basics](international-clients-tax-basics.md)).

## Sources

[Stripe: how disputes work](https://docs.stripe.com/disputes/how-disputes-work) · [Stripe: responding to disputes](https://docs.stripe.com/disputes/responding) · [Stripe: dispute best practices](https://docs.stripe.com/disputes/best-practices) · [Stripe: 3D Secure](https://docs.stripe.com/payments/3d-secure/authentication-flow) · [Stripe: statement descriptors](https://docs.stripe.com/get-started/account/statement-descriptors) · [Stripe: Visa CE 3.0](https://support.stripe.com/questions/how-does-stripe-support-visa-compelling-evidence-3-0) · [Visa CE 3.0 merchant readiness (PDF)](https://usa.review.visa.com/content/dam/VCOM/regional/na/us/support-legal/documents/compelling-evidence-3.0-merchant-readiness-mar2023.pdf)

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
