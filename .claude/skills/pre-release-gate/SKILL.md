---
name: pre-release-gate
description: Use before a production deploy or launch. Produces a go/no-go.
---

# pre-release-gate

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

Check: secret scan, headers and CSP, backups and a recent restore drill (docs/11, docs/operations.md), alerts, dependency advisories, privacy audit, rollback plan, checklists/pre-deploy.md and checklists/launch-checklist.md.

## Failure criteria

Output GO or NO-GO with each item, evidence and owner. Unverified items are NO-GO unless a human accepts the risk in writing.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
