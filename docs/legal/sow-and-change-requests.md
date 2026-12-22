# Statement of Work (SOW) and change requests

> **Not legal advice.** Template: [`templates/sow-template.md`](../../templates/sow-template.md).

The SOW is where most disputes are won or lost. A client rarely argues about the liability cap; they argue about whether the thing you delivered is the thing they paid for. A good SOW makes that question boring.

## What goes in

1. **Reference to the MSA** and the DPA annex that applies.
2. **Objective,** one paragraph in the client's language: what problem this solves.
3. **Deliverables,** as a numbered list of things you can point at: "a chat widget on the client's site that answers from the documents in folder X, with handover to a human by email", not "an AI chatbot".
4. **Out of scope,** as a list. This is the most useful section in the document. Content writing, data cleaning, extra languages, new integrations, training more than N people, support outside hours.
5. **Assumptions and dependencies:** what the client provides and by when (accounts, access, content, a test dataset, a named decision-maker). Delays on their side move your dates.
6. **Milestones and timeline,** relative to dependencies ("10 working days after access is granted"), not fixed calendar dates you can't control.
7. **Acceptance criteria and procedure** (below).
8. **Fees and payment schedule:** setup, milestones, retainer, what each covers, what happens to unused retainer hours. If a fee is non-refundable, say so plainly and say why (for example, it pays for work done before acceptance); consumer law may override this for consumers.
9. **Ongoing services,** if any: what maintenance includes (updates, monitoring, a number of change hours), response times, and what it does not include.
10. **Personal data:** which DPA annex applies, or a statement that no personal data is processed.
11. **Accounts and handover:** which accounts the client owns, what is handed over at the end (documentation, environment variable names, runbooks, a recorded walkthrough).

## Acceptance

Acceptance is the moment the client agrees the deliverable meets the SOW. Write it so it happens on a known date with evidence.

- **Acceptance criteria:** testable statements tied to the deliverables list. "Answers the 20 questions in Annex A correctly from the provided documents"; "a form submission appears in the CRM within one minute"; "an unauthenticated request to the webhook is rejected".
- **Notice of delivery:** you send a written notice (email is fine) saying the deliverable is ready, where to test it, and that the review period starts now.
- **Review period:** a fixed number of working days (5 to 10 is common).
- **Defect report:** during the period the client reports, in writing, specific failures against the criteria. You fix those, then send a new notice for the affected items only.
- **Deemed acceptance:** if the period ends without a written defect report, or the client uses the deliverable in production for its business, it is accepted. Deemed acceptance is fair only if the client had a real chance to test; a notice that starts the clock is what makes it fair.
- **Minor defects** don't block acceptance; they go on a fix list.

Keep the notice, any replies and the date. It is your strongest evidence if a payment is disputed later ([payments and chargebacks](payments-and-chargebacks.md)).

## Change requests

Scope creep is rarely malicious; it's the client learning what they want. Make change cheap to ask for and explicit to approve.

1. **Request:** anyone can ask, in writing.
2. **Impact note:** you reply with what changes, the extra cost or hours, the effect on timeline, and any new data or vendors (a new vendor may be a new sub-processor: [sub-processors](subprocessors-and-transfers.md)).
3. **Approval:** the client approves in writing (a signed change order, or an email from the named decision-maker if the MSA allows it).
4. **Only then** do the work. The MSA should say you aren't obliged to do out-of-scope work without an approved change.

Small, frequent changes can run against a pre-paid bank of hours in a retainer; track them anyway.

## Traps

- **Deliverables described as outcomes** ("increase bookings by 20%"). You don't control outcomes.
- **No out-of-scope list.** Everything becomes "obviously included".
- **Acceptance by vibes:** "when the client is satisfied".
- **A maintenance retainer with no definition of maintenance.** It becomes unlimited development.
- **Starting work before signature and deposit,** "to be helpful". The leverage is gone the moment you deliver.

---

[Legal](README.md) · [Chapter 29](../29-legal-contracts-for-builders.md)
