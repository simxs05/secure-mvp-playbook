---
name: ai-feature-security
description: Use when building or changing anything that calls a language model, renders model output, gives a model tools or function calls, runs an agent loop, adds retrieval over user content, or connects an MCP server. Covers prompt injection, tool scopes and approvals, output handling, cost caps, data sent to providers and MCP pinning.
---

# ai-feature-security

Follow [AGENTS.md](../../../AGENTS.md) section 5. Background: [chapter 09](../../../docs/09-ai-features.md), [chapter 23](../../../docs/23-ai-agents-and-mcp.md), and the AI section of [chapter 19](../../../docs/19-more-attack-surfaces.md).

## Inputs

- What the model reads (user text, documents, web pages, emails, tool results).
- What the model can do (tools, MCP servers, write actions, outbound requests).
- Who pays for calls, and the current budget or plan limits.

## Files to inspect

- In the target project: every model call site, system prompts, tool or function definitions, MCP config files, the code that renders or parses model output, and any retrieval index.
- In this repo:
  - [`examples/worker/src/cost-cap.ts`](../../../examples/worker/src/cost-cap.ts): atomic daily budget reservation before a paid call.
  - [`examples/worker/src/observability.ts`](../../../examples/worker/src/observability.ts): `cost_cap` alert and redacted logs.
  - [`examples/worker/src/audit-log.ts`](../../../examples/worker/src/audit-log.ts): append-only, hash-chained log for tool calls.
  - [`docs/threat-models/ai-saas.md`](../../../docs/threat-models/ai-saas.md) and `docs/feature-threats/README.md` (when present, see ai-chat).

## Threats to consider

- **Prompt injection** (direct and indirect): instructions inside documents, web pages, emails or tool results steering the model.
- **Excessive agency**: tools that send, pay, delete, publish or change permissions without a human approval step.
- **Improper output handling**: model text rendered as HTML, used in SQL, shell, URLs or file paths, or trusted as JSON without schema validation.
- **Data exfiltration**: model emits links or images whose URLs carry user data; fetch tools reach internal addresses (SSRF).
- **Unbounded consumption**: no per-user or per-day cap, retries and agent loops multiplying cost.
- **Sensitive data in prompts**: secrets, other tenants' data, or more personal data than the task needs.
- **MCP**: tool poisoning, rug pulls (definitions change after approval), tool shadowing, token passthrough.

## Steps

1. Map inputs and actions: draw which untrusted sources reach the model and which tools it can call.
2. For each tool, record scope, credentials used, reversible or not, and whether a human approves it.
3. Confirm the budget is reserved **before** each paid call and fails closed at the cap.
4. Confirm output is escaped before rendering and JSON is validated against a schema; no execution of model text.
5. Confirm no secrets or cross-tenant data enter the prompt; minimize personal data.
6. For MCP: read full tool descriptions and schemas, pin versions, pin approved definitions by hash, connect only what the task needs.
7. Log every tool call with user, tool, redacted arguments, result and approver.

## Tests to write and run

Model on (titles verified):

- `reserves budget atomically and fails closed at the cap` and `does not overspend under concurrent reservations` in [`examples/worker/test/app.test.ts`](../../../examples/worker/test/app.test.ts).
- `a refusal at the cost cap raises one alert, then counts the rest` in [`examples/worker/test/observability.test.ts`](../../../examples/worker/test/observability.test.ts).
- `does not fork under concurrent appends` in [`examples/worker/test/advanced.test.ts`](../../../examples/worker/test/advanced.test.ts) (audit log integrity).

Add for the feature: an injected instruction in a document does not trigger a write tool; a write tool without approval returns "pending approval"; model output with `<script>` renders as text; invalid JSON from the model is rejected; a fetch tool refuses `http://169.254.169.254/` and `localhost`. Run `npm test` in the touched project.

## Failure criteria

- Any irreversible tool action (send, pay, delete, publish, deploy, permission change) without human approval fails.
- Any paid call path without a budget check before the call fails.
- Model output executed, or rendered unescaped, fails.
- A secret in a prompt, context file or committed MCP config fails; tell the user to rotate it.

## Report format

```
## AI feature security: <feature>
Untrusted inputs reaching the model:
| Tool / action | Scope | Reversible? | Human approval? | Credential | Status | Evidence (file:line) |
|---|---|---|---|---|---|---|

Budget: cap value, where checked (file:line), fails closed? (test name)
Output handling: rendering, parsing, schema
Tests run: <command> -> <pass>/<fail>
Not checked:
```

End with the Security report block from AGENTS.md section 5.
