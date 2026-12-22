# Client onboarding: legal and access checklist

> **Checklist, not legal advice.** Copy it into each new client's folder. Background: [chapter 29](../docs/29-legal-contracts-for-builders.md), [chapter 28](../docs/28-team-secrets-and-access.md).

## Before any work

- [ ] Client's full legal name, address, registration and VAT/tax numbers confirmed
- [ ] VAT treatment decided with your accountant (reverse charge, outside scope, domestic); VAT number checked in VIES for EU business clients
- [ ] Tax form ready if the client is in the US (W-8BEN for individuals and sole proprietors, W-8BEN-E for entities) ([tax basics](../docs/legal/international-clients-tax-basics.md))
- [ ] MSA signed ([template](msa-template.md)), or the client's paper reviewed: liability cap, IP, indemnities, payment terms, audit rights
- [ ] SOW signed with deliverables, out-of-scope list, dependencies, acceptance criteria and review period ([template](sow-template.md))
- [ ] Personal data? DPA signed with an Annex 1 for this service ([template](dpa-template.md), [checklist](dpa-checklist.md))
- [ ] Health data? Stop and read [HIPAA and health data](../docs/legal/hipaa-and-health-data.md); BAAs in place with every vendor before any PHI
- [ ] Sub-processor list shared and approved ([template](subprocessor-list-template.md))
- [ ] AI features: disclosure to users, human approval points and model providers written into the SOW
- [ ] Deposit or setup fee received
- [ ] Signed PDFs and signing audit trail stored in the client folder

## Accounts and access

- [ ] Client created the production accounts on their own email and billing; you are invited ([chapter 28](../docs/28-team-secrets-and-access.md#agency-or-freelancer-building-for-clients))
- [ ] MFA on every account you use; your access recorded in an [access register](access-register.md)
- [ ] Shared credentials only through a per-client vault; nothing by email or chat
- [ ] EU regions selected where offered
- [ ] Tool licences allow the way you will run them (for example, the client's own automation instance rather than one you host for them: [chapter 20](../docs/20-automation-platforms.md#the-licence-what-you-may-sell))

## During the project

- [ ] Change requests approved in writing before the work
- [ ] New vendor or new data type: DPA annex updated, sub-processor notice sent
- [ ] No production personal data on your laptop; any debug copy has a deletion date

## Delivery and acceptance

- [ ] Delivery notice sent, review period dates stated; notice and replies saved
- [ ] Acceptance recorded (written, or deemed at the end of the period)
- [ ] Evidence kept: screenshots of the deliverable running, logs, client acknowledgements ([payments and chargebacks](../docs/legal/payments-and-chargebacks.md))

## End of engagement

- [ ] Handover runbook done: accounts transferred, secrets rotated, your access removed ([chapter 28, runbook 4](../docs/28-team-secrets-and-access.md#runbook-4-handing-a-project-to-a-client-or-a-buyer); [offboarding checklist](offboarding-checklist.md))
- [ ] Personal data returned or deleted as the client chose; written confirmation sent
- [ ] Final invoice paid; signed documents archived for the period your accountant advises
