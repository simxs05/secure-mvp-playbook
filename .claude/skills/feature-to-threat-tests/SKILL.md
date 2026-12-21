---
name: feature-to-threat-tests
description: Use when implementing a new feature or a feature request, before writing code. Turns it into an attack-scenario table and failing-first tests.
---

# feature-to-threat-tests

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

Pick the closest file in docs/feature-threats/ (if present) or the chapter. Build a table: attack scenario, what to verify, test name, control. Write each row as a failing test, then implement until it passes.

## Failure criteria

A feature with no negative test for authz, tenant scope and abuse is not done.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
