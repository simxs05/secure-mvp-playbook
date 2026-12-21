---
name: ai-feature-security
description: Use when building or changing anything that calls a model, gives a model tools, or connects MCP servers.
---

# ai-feature-security

Follow [AGENTS.md](../../../AGENTS.md) section 5.

## Procedure

Check prompt injection paths, tool scopes and approvals, output handling (escape, schema-validate), cost caps before calls (examples/worker/src/cost-cap.ts), secrets out of prompts, MCP pinning. Follow docs/09-ai-features.md and docs/23-ai-agents-and-mcp.md.

## Failure criteria

Any irreversible tool action without human approval, or unbounded spend, fails.

## Report

Findings table (finding, status, severity, evidence, control), tests run with results, what was not checked.
