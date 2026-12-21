# Feature threats: the features everyone builds

Every SaaS ends up with the same eight features: team invites, password reset, file uploads, payments, API keys, an admin panel, an AI chat and a data export or delete button. Each one is a small, well-known attack surface, and each one has public incidents or advisories behind it.

The [threat model](../threat-model.md) and the [app-type profiles](../threat-models/README.md) start from the kind of product. These pages start from the feature you are about to build this week.

| Feature | What it protects | The classic mistake |
|---|---|---|
| [Team invites](team-invites.md) | Who can join a tenant, with which role | An invite link that anyone can accept, with any account, as many times as they like |
| [Password reset and account recovery](password-reset.md) | The account itself | A reset link sent to an address the attacker chose, or a recovery path weaker than the login |
| [File uploads](file-uploads.md) | Your origin, your servers, your users' privacy | Trusting the file name and the browser's Content-Type, then serving the file inline |
| [Payments](payments.md) | Money and paid features | Granting access from the browser redirect instead of a verified webhook |
| [API keys](api-keys.md) | Programmatic access to customer data | Keys stored in plaintext, never scoped, never revoked |
| [Admin panel](admin-panel.md) | Everything, for everyone | An internal tool that skips the checks the product has |
| [AI chat](ai-chat.md) | Other users' data, your bill, your word | Treating model output as trusted, and letting the model act with the server's privileges |
| [Data export and deletion](data-export-and-deletion.md) | Personal data on the way out | Handing an export to whoever asks, and "deleting" by setting a flag |

## How each page works

1. **What goes wrong:** real, public incidents and well-documented attack classes, with links. Nothing is invented; where a story is a pattern rather than a named incident, it says so.
2. **Threat, control, test:** 8 to 12 rows. The test column is either an **existing test** in this repo (exact title and file, so you can grep for it and run it) or **write this test**, with the assertion it must make.
3. **Minimal secure implementation:** a sketch for each stack, Cloudflare Workers + D1 and Supabase + Next.js on Vercel.
4. **Checklist** to copy into your pull request.

## What is implemented in this repo

| Feature | Worker example | Tests |
|---|---|---|
| Team invites | [`examples/worker/src/invites.ts`](../../examples/worker/src/invites.ts) | `examples/worker/test/features.test.ts`, *team invites* block |
| Magic links (recovery-style sign-in) | `magicLink()` and `verifyMagicLink()` in [`examples/worker/src/index.ts`](../../examples/worker/src/index.ts) | `examples/worker/test/app.test.ts`, *admin: magic link, session, CSRF, audit log* block |
| Sign-out with `Clear-Site-Data` | [`examples/worker/src/session.ts`](../../examples/worker/src/session.ts) | `examples/worker/test/app.test.ts` |
| File upload checks | [`examples/worker/src/upload.ts`](../../examples/worker/src/upload.ts) | `examples/worker/test/features.test.ts`, *upload validation* block |
| Webhooks (the pattern payments use) | [`examples/worker/src/webhook-verify.ts`](../../examples/worker/src/webhook-verify.ts) | `examples/worker/test/security.test.ts`, `examples/worker/test/app.test.ts` |
| API keys | [`examples/worker/src/api-keys.ts`](../../examples/worker/src/api-keys.ts) | `examples/worker/test/features.test.ts`, *API keys* block |
| Admin session, CSRF, audit log | [`examples/worker/src/index.ts`](../../examples/worker/src/index.ts), [`audit-log.ts`](../../examples/worker/src/audit-log.ts) | `examples/worker/test/app.test.ts`, `examples/worker/test/advanced.test.ts` |
| AI cost cap | [`examples/worker/src/cost-cap.ts`](../../examples/worker/src/cost-cap.ts) | `examples/worker/test/app.test.ts` |
| Erasure by crypto-shredding | [`examples/worker/src/crypto-shred.ts`](../../examples/worker/src/crypto-shred.ts) | `examples/worker/test/advanced.test.ts` |
| Tenant isolation (RLS) | [`examples/supabase/supabase/migrations/`](../../examples/supabase/supabase/migrations) | `examples/supabase/supabase/tests/security.test.sql` (pgTAP) |

Rows marked "write this test" are your build list. The [ASVS mapping](../asvs-mapping.md) shows which requirements these tests now prove.

## Using these pages with a coding agent

Point your agent at the page for the feature and at the `feature-to-threat-tests` skill in [`.claude/skills/`](../../.claude/skills). Ask it to turn every "write this test" row into a failing test first, then implement until it passes ([AGENTS.md](../../AGENTS.md), section 5).

---

[Threat model](../threat-model.md) · [Threat models by app type](../threat-models/README.md) · [Contents](../../README.md#contents) · [Team invites →](team-invites.md)
