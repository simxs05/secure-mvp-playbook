# 20 · Automation platforms (n8n, Make, Zapier)

Many MVPs run half their backend in a workflow tool: a chat widget posts to an n8n webhook, a voice agent calls a workflow after every call, a form lands in a Google Sheet. These tools are fast to build with, and they're also the easiest place to leak a key or get a surprise bill. This chapter comes from running client automations in production (chatbots, voice agents, invoice parsing, email responders) and collects the rules that held up.

## The shape that works: never expose the workflow URL

```
Browser ──► your proxy (Worker / Edge Function / API route) ──► n8n webhook
             CORS, rate limits, validation, secret header        Header Auth + checks
```

- **The browser never sees the webhook URL.** A webhook URL in frontend JavaScript is a public, unauthenticated, unmetered endpoint into your AI bill. The widget calls `/api/chat` on your own domain.
- **The proxy holds the secrets** (workflow URL and shared secret) as platform secrets, never in source: `wrangler secret put`, Supabase Edge Function secrets, Vercel environment variables.
- **The proxy does the cheap rejections first**: exact-origin CORS (no `*` in production), body size and length limits, and rate limits at three levels: per session (a few seconds between messages), per IP per day, and a **global daily cap** that bounds your worst-case spend (see [02](02-scope-and-stack.md) cost caps).

## Webhook authentication options in n8n, ranked

| Option | What it proves | Use when |
| --- | --- | --- |
| None | Nothing | Never in production. The UUID in the path is not a secret: it ends up in logs, browser history and screenshots. |
| Basic Auth | Caller knows a password | Legacy callers that can only do Basic. |
| **Header Auth** (e.g. `x-proxy-secret`) | Caller knows a shared secret | **Your own proxy → n8n.** Simple, and fine over HTTPS when only your proxy holds the secret. |
| JWT Auth | Caller holds a signing key; token can expire | Several internal callers, or you need short-lived tokens. |
| **Provider signature (HMAC over the raw body)** | The request came from that provider *and* wasn't altered | **Third-party webhooks** (Stripe, Retell, GitHub, Svix-style). Verify in a Code node or, better, in your proxy before n8n. See [08](08-webhooks.md). |
| IP allow-list | Request came from a known range | Extra layer only. Provider ranges change and shared clouds are shared. |

Rules that apply whichever you pick:

- **Rotate** the shared secret like any key ([06](06-secrets-and-keys.md)); support two values during rotation.
- **If you re-check a secret in a Code node, don't hardcode it there and don't compare with `!==`.** Read it from the environment and use a constant-time comparison (`crypto.timingSafeEqual` on equal-length buffers). Workflow JSON gets exported, shared and pasted into tickets; a secret inside it is a leaked secret.
- **Signature checks need the raw body.** Enable the raw-body option on the Webhook node; re-serialised JSON won't match the signature.
- **Reject old timestamps** (5 minutes) and record event IDs to drop replays, exactly as in [08](08-webhooks.md).

## Credentials and workflow exports

- Use the platform's **credential store**, never literal keys in HTTP Request nodes or expressions. Credentials are encrypted at rest; node parameters are not, and they ship with every export.
- **Treat every exported workflow JSON as sensitive.** Before sharing one (template marketplace, client handover, a forum question), search it for `Bearer`, `sk-`, `key`, `token`, `secret`, webhook URLs and sheet/document IDs. Run gitleaks on any repo that stores exports.
- **One credential per client and per purpose**, with the narrowest scope the provider offers (a Google OAuth app limited to one spreadsheet's scope where possible, a restricted Stripe key, a project-scoped AI key with its own spend limit).
- When a client relationship ends, **revoke** the credentials on the provider side, not just delete them in n8n.

## Self-hosted n8n: the server checklist

Managed hosts (Elestio, Railway, a VPS) give you a running instance; hardening it is still your job.

- **Back up `N8N_ENCRYPTION_KEY`** separately from the database. Lose it and every stored credential is unreadable; leak it with a DB dump and every credential is readable.
- **Put the editor behind real auth**: owner account with a strong password plus MFA, or SSO; ideally also behind Cloudflare Access or a VPN so the login page isn't public at all. Only `/webhook/*` needs to be reachable from the internet.
- **Block environment access from workflows** (`N8N_BLOCK_ENV_ACCESS_IN_NODE=true`) unless you need it, so a workflow editor or an injected expression can't read every server secret. If you do expose specific values, expose only those.
- **Disable what you don't use**: the public REST API (`N8N_PUBLIC_API_DISABLED=true`), community nodes from unknown authors, the Execute Command node.
- **Patch quickly.** Workflow engines evaluate user-supplied expressions and code, and that class of bug produces remote-code-execution advisories. Pin a version, watch the release notes and security advisories, and upgrade within days for critical fixes.
- **Prune execution data** (`EXECUTIONS_DATA_PRUNE=true`, a max age in line with your retention policy). Execution logs store full payloads: chat messages, call transcripts, emails. Those are personal data under GDPR, and they sit there forever by default.
- HTTPS only, secure cookies on, and the database not exposed on a public port.

## AI inside workflows

- **Validate before you spend**: length bounds on user input (e.g. 2 to 500 characters) in the proxy and again in the workflow.
- A cheap **classifier step** to drop obvious prompt-injection and abuse before the expensive model call helps, but it is a filter, not a boundary. The real boundary is what the model's tools can do: no tool that can send email, refund, delete or query other customers' data on the model's say-so ([09](09-ai-features.md)).
- **Budget watchdog**: a scheduled workflow that sums usage per client and alerts (or switches the agent off) when a limit is crossed. Pair it with the provider's hard spend limit; the watchdog is how you notice, the provider limit is what actually stops the bleeding.

## Spreadsheets as a database

Google Sheets is a fine MVP data store for low volume, and a privacy liability if you forget what it is:

- Anyone with edit access to the sheet has all the data, version history included. Share it with the service account and named people only, never "anyone with the link".
- Store the minimum (do you need the full phone number, or the last four digits?), and add a **deletion path**: when a caller or user asks for erasure, a flag column triggers a workflow that removes the row *and* the execution logs, and alerts a human ([10](10-privacy-and-gdpr.md)).
- Cell values that start with `=`, `+`, `-` or `@` are executed as formulas when someone exports to CSV and opens it (**CSV / formula injection**). Prefix user-supplied text with `'` before writing it.

## When you run automations for clients: the paperwork

If you build or operate a workflow that processes a client's customers' data, **you are the client's processor** under GDPR Art. 28, and a written data processing agreement is legally required, not optional. Use [`templates/dpa-checklist.md`](../templates/dpa-checklist.md) to check one, and list every tool in the chain (n8n host, AI provider, voice provider, Google) as a sub-processor.

## Checklist

- [ ] Browser talks only to your proxy; the workflow URL is a secret on the server
- [ ] Every production webhook has auth: Header Auth from your proxy, signature checks for third parties
- [ ] No secret literal in any node, expression or exported JSON; constant-time comparisons
- [ ] Session, IP and global daily limits in front of anything that costs money
- [ ] Self-hosted: encryption key backed up, editor behind auth + MFA, env access blocked, unused features off, patched
- [ ] Execution data pruned to match the privacy policy
- [ ] Deletion requests remove the data everywhere, including logs and sheets
- [ ] A DPA with every client whose customers' data flows through your workflows

## Further reading

n8n docs: Webhook node authentication, security environment variables, execution data pruning · OWASP Cheat Sheets: Secrets Management, CSV Injection · GDPR Art. 28 · [Chapter 08](08-webhooks.md)

---

[← More attack surfaces](19-more-attack-surfaces.md) · [Contents](../README.md#contents) · [Advanced Supabase, Vercel, Cloudflare →](21-advanced-platforms.md)
