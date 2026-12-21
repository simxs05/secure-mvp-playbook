---
name: threat-model
description: Use when asked to threat model a codebase, or before a large feature or audit. Produces a project-specific STRIDE model with confirmed, suspected and unverified findings.
---

# threat-model

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

Inventory routes, schema and migrations, auth and roles, env vars and secrets, storage, integrations and webhooks, AI tools and MCP servers. Map each to STRIDE using docs/threat-model.md and the closest profile in docs/threat-models/. For each finding record status (confirmed with file:line evidence, suspected, unverified), severity and the control chapter.

## Failure criteria

Never claim absence of bugs; list what you did not inspect.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
