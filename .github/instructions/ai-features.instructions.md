---
applyTo: "**/ai/**,**/llm/**,**/agents/**,**/*prompt*.ts,**/*agent*.ts,**/.mcp.json,**/cost-cap.ts"
---

# AI features and MCP

Follow `AGENTS.md` section 5 and `docs/09-ai-features.md`, `docs/23-ai-agents-and-mcp.md`.

- AI drafts, a human approves irreversible actions (send, pay, delete, publish, deploy, permissions).
- Reserve budget before every paid call and fail closed at the cap (`examples/worker/src/cost-cap.ts`).
- Model output is untrusted: escape before rendering, schema-validate JSON, never execute it or build SQL, shell, paths or URLs from it.
- Content the model reads can carry injected instructions; agents reading it get no powerful tools without approval.
- No secrets or other tenants' data in prompts. MCP servers pinned and reviewed; never forward user tokens.
