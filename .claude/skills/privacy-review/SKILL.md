---
name: privacy-review
description: Use when a change adds data fields, cookies, storage, third-party hosts, logs or exports.
---

# privacy-review

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

Produce a data inventory delta, list new cookies, storage keys and hosts (run examples/privacy-audit), retention and deletion paths, and the privacy policy changes needed (docs/10, docs/17, templates/privacy-policy.md).

## Failure criteria

New personal data without retention, deletion path and policy update fails.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
