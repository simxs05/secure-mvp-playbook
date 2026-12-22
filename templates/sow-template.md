# Statement of Work [NUMBER] · [PROJECT NAME]

> **Template, not legal advice.** Fill every `[PLACEHOLDER]` and remove the *Drafting notes*. Background: [`docs/legal/sow-and-change-requests.md`](../docs/legal/sow-and-change-requests.md).

This SOW is made under the Master Services Agreement between [PROVIDER] and [CLIENT] dated [DATE] (the "MSA"). Terms defined in the MSA have the same meaning here.

## 1. Objective

[One paragraph, in the client's words: the problem this project solves and for whom.]

## 2. Deliverables

| # | Deliverable | Description (what you can point at) |
|---|---|---|
| D1 | [e.g. Support chat widget] | [Embedded on [SITE]; answers from documents in [LOCATION]; hands over to a human by email when unsure] |
| D2 | [e.g. Admin runbook] | [PDF or Markdown: how to update content, rotate keys, pause the bot] |
| D3 | [e.g. Handover session] | [One recorded session of up to [60] minutes] |

## 3. Out of scope

- [Content writing or editing]
- [Cleaning or migrating existing data]
- [Additional languages, channels or integrations]
- [Training beyond the handover session]
- [Support outside the hours in section 7]
- [Anything not listed in section 2]

## 4. Client dependencies

| What | By when |
|---|---|
| [Accounts created on Client's billing and Provider invited: LIST] | [DATE or "before kickoff"] |
| [Source documents / test data] | [DATE] |
| [Named decision-maker: NAME, EMAIL] | Kickoff |

Timelines in section 5 start when the dependencies are met.

## 5. Milestones

| Milestone | Deliverables | Target |
|---|---|---|
| M1 [Build ready for review] | D1 | [N] working days after dependencies are met |
| M2 [Handover] | D2, D3 | [N] working days after M1 acceptance |

## 6. Acceptance

6.1 **Criteria.** A deliverable is accepted when it meets these criteria:

| Deliverable | Acceptance criteria (testable) |
|---|---|
| D1 | [Answers the [20] questions in Annex A correctly from the provided documents; refuses the [5] out-of-scope questions in Annex A; an unauthenticated request to the backend is rejected; a handover email arrives within [2] minutes] |
| D2 | [Covers the topics listed in section 2] |

6.2 **Notice.** Provider sends a written delivery notice saying where and how to test. The review period of [5 / 10] working days starts the day after the notice.

6.3 **Defects.** During the review period Client reports in writing any failure to meet the criteria, with enough detail to reproduce it. Provider fixes reported failures and sends a new notice for the affected items; a new review period of [3] working days applies to them only.

6.4 **Deemed acceptance.** A deliverable is accepted at the end of its review period if no written defect report was received, or earlier if Client uses it in production for its business.

6.5 Minor issues that don't stop the deliverable meeting the criteria don't block acceptance; Provider fixes them within the warranty period.

## 7. Ongoing services (optional)

| Item | Included |
|---|---|
| Monitoring and updates | [Platform and dependency updates, monthly] |
| Changes | [Up to [N] hours per month; unused hours [do / don't] roll over] |
| Response time | [Next working day for incidents reported to [EMAIL]] |
| Hours | [Working days, [HOURS] [TIMEZONE]] |
| Not included | [New features, new integrations, content] |

Minimum term: [none / N months]. Notice to end: [30] days.

## 8. Fees and payment

| Item | Amount | Invoiced |
|---|---|---|
| Setup | [AMOUNT CURRENCY] | On signature of this SOW |
| Milestone M1 | [AMOUNT] | On acceptance of M1 |
| Monthly services | [AMOUNT] per month | Monthly in advance, from [acceptance of M1] |

[If any fee is non-refundable, say which and why, e.g. "The setup fee covers work performed before acceptance and is not refundable once work has started." Consumer law may override this for consumers.]

## 9. Personal data

[Annex [N] of the DPA dated [DATE] applies to this SOW.] OR [No personal data is processed under this SOW.]

## 10. Accounts and handover

Client owns: [LIST OF ACCOUNTS]. At handover Provider delivers: documentation, the names (not values) of environment variables and where each is set, runbooks, and confirmation of access removed and secrets rotated ([chapter 28, runbook 4](../docs/28-team-secrets-and-access.md#runbook-4-handing-a-project-to-a-client-or-a-buyer)).

## Annex A: acceptance test set

[Questions, inputs and expected results.]

| Provider | Client |
|---|---|
| Name and signature: | Name and signature: |
| Date: | Date: |

---

## Change order [NUMBER] to SOW [NUMBER]

| Field | Detail |
|---|---|
| Requested by / date | |
| Change | |
| Impact on fees | |
| Impact on timeline | |
| New data, vendors or sub-processors | [None / list: triggers a sub-processor notice] |
| Approved by Client (name, date) | |
| Approved by Provider (name, date) | |
