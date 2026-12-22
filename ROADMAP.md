# Roadmap

What is planned next, in rough priority order. Nothing here is promised by a date. Ideas come from [docs/inspiration-backlog.md](docs/inspiration-backlog.md), which also records where each idea comes from and the legal path for using it. Suggestions are welcome: open an issue.

## Next
- **Hallucinated and fresh package guard:** an agent rule plus a check that every newly added npm package exists, is not brand new, and is not a near-miss of a popular name.
- **zizmor on the workflows:** catch template injection, risky `pull_request_target` use and excess permissions in `.github/workflows/`.
- **Authorization matrix tests:** one file listing roles, routes and expected results, which generates Vitest and pgTAP cases; an invariant requires every route to be listed.
- **Privacy threat table (LINDDUN categories)** next to the STRIDE table in the threat model.
- **Agentic and MCP risk IDs:** map chapter 23 and the AI chat feature page to the OWASP agentic, MCP and LLM risk lists.

## Later
- LLM red-team job (prompt injection, PII leakage and system-prompt extraction probes against the AI drafting endpoint in mock mode).
- Custom CodeQL or Semgrep rules to replace the most fragile regex rules in the diff guard.
- HTTP Observatory header grade in CI, crypto test vectors (Wycheproof), CI egress control.
- Two-person rule for destructive admin actions in the Worker example.
- Subresource Integrity rule, WSTG IDs on threat tests, a DPIA draft generated from the data inventory.

## Not planned
- Stacks other than Supabase + Vercel/Next.js and Cloudflare Workers + D1. Depth on two stacks is the point; adaptations by others are welcome as separate repos.
- Being an audited product or legal advice. This stays a playbook with tested examples.

See [CHANGELOG.md](CHANGELOG.md) for what has shipped.
