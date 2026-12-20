# 02 · Scope and stack

An MVP is the smallest thing that proves the idea, on infrastructure that costs nothing until it works.

- **Static first.** Marketing pages as static files on an edge host: no server, no database, almost nothing to attack.
- **Serverless for the rest.** Edge functions for forms and APIs, a managed SQL database, object storage for files.
- **Know your quotas.** Write down request, CPU and database limits before you build. Design batch jobs to fit them.
- **Hard cost caps on anything paid.** AI and enrichment calls check a daily budget *before* they run ([example](../examples/worker/src/cost-cap.ts)).
- **Development is safe by default.** Sending, charging and messaging run in mock mode unless explicitly switched to live. Dev-only routes refuse to run in production.

---

[← Principles](01-principles.md) · [Contents](../README.md#contents) · [Accounts and 2FA →](03-accounts-and-2fa.md)
