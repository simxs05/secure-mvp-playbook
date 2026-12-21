---
name: security-diff-review
description: Use before finishing any change or when reviewing a PR diff. Checks the diff against the invariants and the 11 non-negotiables.
---

# security-diff-review

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

Read the full diff. Look for removed or weakened checks (RLS, CSRF, signatures, CSP, rate limits), widened grants or roles, new third-party hosts or packages, secrets, NEXT_PUBLIC_ secrets, unsafe-inline, edited tests or security/invariants.json. Run node scripts/security-diff-guard.mjs if present.

## Failure criteria

Output findings as blocking or non-blocking, each with file:line.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
