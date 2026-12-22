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

Whether you use a managed host or your own VPS ([options compared below](#where-to-run-n8n-options-compared)), the host gives you a running instance; hardening it is still your job.

- **Back up `N8N_ENCRYPTION_KEY`** separately from the database. Lose it and every stored credential is unreadable; leak it with a DB dump and every credential is readable.
- **Put the editor behind real auth**: owner account with a strong password plus MFA, or SSO; ideally also behind Cloudflare Access or a VPN so the login page isn't public at all. Only `/webhook/*` needs to be reachable from the internet.
- **Block environment access from workflows** (`N8N_BLOCK_ENV_ACCESS_IN_NODE=true`, the current default; only the exact value `false` turns it off), so a workflow editor or an injected expression can't read every server secret. Check older installs and host templates that may set it to `false`.
- **Disable what you don't use**: the public REST API (`N8N_PUBLIC_API_DISABLED=true`), community nodes from unknown authors. Current versions exclude the Execute Command and Local File Trigger nodes by default (`NODES_EXCLUDE`); don't re-enable them on an instance other people can edit.
- **Isolate Code node execution with task runners.** n8n calls them the only isolation layer between user-supplied code and n8n; on 1.x they had to be switched on (`N8N_RUNNERS_ENABLED=true`), and the docs recommend external mode (a separate runners container) for production.
- **Patch quickly.** Workflow engines evaluate user-supplied expressions and code, and that class of bug produces remote-code-execution advisories. Recent examples from n8n's own [security advisories](https://github.com/n8n-io/n8n/security/advisories): CVE-2025-68613, code execution through expression injection by an authenticated user (fixed in 1.122.0); CVE-2026-21858, unauthenticated file access through webhook and form handling, rated critical (fixed in 1.121.0); and a further expression sandbox escape fixed in 2.49.2 and 3.4.0 (November 2026). Pin a version, watch the advisories, and upgrade within days for critical fixes. If a host manages updates for you, check how fast it ships them.
- **Prune execution data to match your retention policy.** Execution logs store full payloads: chat messages, call transcripts, emails, all personal data under GDPR. Current versions prune by default (`EXECUTIONS_DATA_PRUNE=true`, `EXECUTIONS_DATA_MAX_AGE=336` hours, so 14 days, and at most 10,000 executions); set the age your privacy policy promises, and consider not saving successful executions at all (`EXECUTIONS_DATA_SAVE_ON_SUCCESS=none`) for flows that carry personal data. Check old installs and host templates, which may differ.
- HTTPS only, secure cookies on, and the database not exposed on a public port.

### Where to run n8n: options compared

Prices checked on 2026-12-22 on each vendor's pricing page, cheapest relevant plan, excluding VAT; they change often. Vendors are examples, not endorsements, and none of these links carries a referral ([DISCLOSURE.md](../DISCLOSURE.md)).

| Option | Who updates and backs up | EU region | From (checked 2026-12-22) | Queue mode (Redis + workers) |
|---|---|---|---|---|
| [n8n Cloud](https://n8n.io/pricing/) (official) | n8n | Data stored in Frankfurt, Germany, per n8n | €20/month billed annually (Starter, 2,500 executions/month) | Managed by n8n; you don't run workers |
| [Elestio](https://elest.io/open-source/n8n) (managed open-source hosting) | Elestio: updates in a weekly window you choose, backups (7-day retention on the free support tier) | Yes, several EU providers and countries | $11/month (1 vCPU, 1 GB RAM) | Yes, per Elestio: queue mode with a worker, Postgres and Redis |
| [Sliplane](https://sliplane.io/n8n-hosting) (managed containers) | Server maintenance and daily volume backups by Sliplane; you redeploy to update n8n | Germany, Finland | €9/month | Not stated |
| [Railway](https://railway.com/pricing) (PaaS) | You | Yes (Amsterdam) | $5/month Hobby including $5 of usage, then usage-based | Community templates only |
| [Render](https://render.com/pricing) (PaaS) | You | Yes (Frankfurt) | $7/month instance plus a database from $6/month; Render's own n8n guide recommends a larger instance | Described in Render's own article |
| [Hostinger VPS n8n template](https://www.hostinger.com/vps/n8n-hosting) | You (support helps install and update n8n); weekly backups included | Yes | $4.99/month on a 24-month term, renewing higher | A queue-mode template is offered |
| DIY VPS: [Hetzner](https://www.hetzner.com/cloud/regular-performance/), [DigitalOcean](https://www.digitalocean.com/pricing/droplets), [OVHcloud](https://www.ovhcloud.com/en-ie/vps/) with Docker Compose and a reverse proxy | You, entirely (DigitalOcean backups cost 20% or 30% extra) | Yes | Hetzner CPX from €5.49; DigitalOcean from $6 for 1 GB; OVHcloud VPS from €3.81 | Yes, if you set it up |

n8n's own guide for the DIY path uses [Docker Compose with Traefik and Let's Encrypt](https://docs.n8n.io/deploy/host-n8n/install-options/use-a-cloud-provider/use-docker-compose). Its production notes recommend Postgres rather than SQLite, say queue mode doesn't support SQLite, and say to keep n8n behind a reverse proxy rather than exposed directly ([production requirements](https://docs.n8n.io/deploy/host-n8n/install-options/production-requirements)).

**Whatever you pick, these stay with you:** backing up `N8N_ENCRYPTION_KEY` (n8n generates one on first launch; in queue mode every worker must share it), the owner account's MFA and keeping the editor off the public internet, environment access blocked for workflows, the execution-data retention period, how fast patches land, and which webhook URLs are reachable and how they are authenticated. A managed host changes who runs `docker pull`, not who is accountable for the data.

**How to choose.** For a client project where the client should own everything, n8n Cloud or a managed host in the client's own account is the least work. A DIY VPS is cheapest and most flexible but puts updates, backups and OS patching on you; budget the time. One instance per client keeps data, credentials and blast radius apart; a shared instance means every client's credentials sit behind one owner login.

### The licence: what you may sell

n8n is source-available under the **Sustainable Use License**, not an OSI open-source licence. Its text allows use "only for your own internal business purposes or for non-commercial or personal use", and n8n's [licence FAQ](https://docs.n8n.io/n8n-community-license/community-license/license-faq) spells out what that means for agencies:

- **Allowed:** building, running and maintaining workflows for clients, and charging for creation, setup and maintenance; using n8n behind the scenes in your own product where users only trigger automations you built.
- **Not allowed:** hosting n8n as a service where your clients build their own workflows, or "making n8n available to your customers for them to connect their accounts and build workflows" ([licence text](https://docs.n8n.io/n8n-community-license/community-license)). Embedding the editor in your product is a separate commercial offering ([n8n OEM](https://n8n.io/oem/)).
- **Grey area:** charging a client for hosting an instance on your infrastructure. The FAQ says consulting is fine "as long as you don't offer hosting as well", and points to n8n's licensing team for edge cases. The clean set-up is the client's own instance in the client's own account, with you invited. Write that into the MSA ([chapter 29](29-legal-contracts-for-builders.md)).

Files marked `.ee.` in the source fall under n8n's separate enterprise licence. Other tools (Make, Zapier) are SaaS only, so the question doesn't arise; other self-hostable tools have their own licences, so read them before you sell hosting.

### Sizing, memory and disk

n8n's docs give no fixed CPU or RAM numbers; memory use depends on what flows through. What drives it, from n8n's [memory guide](https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/fix-memory-issues): large JSON or binary payloads, the Code node, manual executions in the editor (which keep data for display) and very long workflows. The fixes are to process in batches, split work into sub-workflows that return only what the parent needs, add RAM, or raise Node's heap limit (`NODE_OPTIONS=--max-old-space-size=...`). Practical rules:

- **Size for the biggest payload, not the average run.** One 100 MB file held in memory several times over is what crashes a small instance.
- **Watch disk, not just RAM.** Execution history and binary data (`filesystem` mode by default) grow until pruned. On SQLite, pruned space is reused rather than returned to the disk; reclaiming it needs a `VACUUM` (`DB_SQLITE_VACUUM_ON_STARTUP=true` does it at startup but blocks while it runs) ([execution data](https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/manage-execution-data)). Deleting a workflow is not a retention policy; pruning is.
- **Use Postgres for anything that matters,** and queue mode (Redis plus workers) when one process can't keep up. If Redis loses queued jobs, those executions are marked as crashed, so treat Redis as part of the system, not a cache.
- **Monitor** disk usage, memory and failed executions, with an alert before the disk fills ([chapter 13](13-monitoring-and-incidents.md)).

## AI inside workflows

- **Validate before you spend**: length bounds on user input (e.g. 2 to 500 characters) in the proxy and again in the workflow.
- A cheap **classifier step** to drop obvious prompt-injection and abuse before the expensive model call helps, but it is a filter, not a boundary. The real boundary is what the model's tools can do: no tool that can send email, refund, delete or query other customers' data on the model's say-so ([09](09-ai-features.md)).
- **Budget watchdog**: a scheduled workflow that sums usage per client and alerts (or switches the agent off) when a limit is crossed. Pair it with the provider's hard spend limit; the watchdog is how you notice, the provider limit is what actually stops the bleeding.

### Structured output from the model

n8n's Structured Output Parser makes the model return fields that match a JSON Schema ([docs](https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.outputparserstructured)). Use it whenever a later node acts on the answer (a route, a label, a row to write), and still check the result in the next node: allowed values only for anything that picks a branch, length limits on free text, and no field ever used as a URL, recipient or query without an allowlist ([chapter 09, section 2](09-ai-features.md#2-output-handling)). The Auto-fixing Output Parser sends a failed output to another model call to repair it ([docs](https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.outputparserautofixing)); that costs a second call and can "fix" an injected answer into a valid-looking one. Prefer reject and retry a bounded number of times, then route to a person.

### Vector stores from a workflow (Supabase pgvector)

The common tutorial set-up for RAG in n8n is a Supabase project with a `documents` table, a `match_documents` function, the Supabase Vector Store node and a Postgres chat-memory table. Supabase's Security Advisor flags it within days, and the quick fixes that circulate make it worse. What to do instead:

- **Know which key n8n holds.** Tutorials paste the `service_role` / secret key into n8n. That key bypasses RLS entirely ([Supabase RLS docs](https://supabase.com/docs/guides/database/postgres/row-level-security)), so RLS does nothing to limit n8n; what RLS protects is the public Data API that anyone with your project URL and anon key can call. Store the key only in n8n's credential store, use a separate Supabase project per client, and rotate it at handover.
- **Enable RLS on every table and don't "fix" the warning with `USING (true)`.** A policy written `FOR ALL USING (true) WITH CHECK (true)` with no `TO` clause applies to `PUBLIC`, which includes `anon` ([PostgreSQL docs](https://www.postgresql.org/docs/current/sql-createpolicy.html)): it silences the "RLS enabled, no policy" notice by opening the table to the internet. If only n8n (through the service key) uses these tables, enable RLS and add **no** policy: nobody else gets in. If an app reads them, write policies `TO authenticated` scoped to the user's tenant ([chapter 15](15-supabase.md)). Supabase's linter also flags permissive policies (lint `0024_permissive_rls_policy`).
- **Pin the function's search path and move the extension.** The Security Advisor lints "Function Search Path Mutable" (0011) and "Extension in Public" (0014) ([database linter](https://supabase.com/docs/guides/database/database-linter)): recreate `match_documents` with `SET search_path = ''` (or a fixed list) and fully qualified names, and keep `vector` in an `extensions` schema.
- **A metadata filter is not tenant isolation.** The standard `match_documents` takes a `filter jsonb` and applies `metadata @> filter` ([Supabase LangChain guide](https://supabase.com/docs/guides/ai/langchain)). If a model, a chat message or a request body can influence that filter, a user can widen it. Set the tenant in the workflow from the authenticated caller, never from model output, or give each client its own table or project ([chapter 09, section 3](09-ai-features.md#3-retrieval-rag-and-tenant-isolation)).
- **Don't key rate limits or memory on a value the caller chooses.** A `session_id` sent by the chat widget is not an identity; anyone can send a new one per message. Rate limit in your proxy by IP and a signed session ([the shape that works](#the-shape-that-works-never-expose-the-workflow-url)).
- **Store only the metadata you need.** Document loaders can attach every field a source offers; Google Drive metadata includes owners' and sharers' names and email addresses and permission lists. Keep a source id, title, tenant and version; drop the rest.
- **Plan updates and deletion from day one.** Give each chunk the id of its source document, so an update deletes the old chunks before inserting new ones and an erasure request can remove every chunk of a document. Use the same embedding model for indexing and querying; switching models means re-embedding everything.

### Scoping an AI automation for a client

The build is the quick part. Before opening the editor, write down for each automation: which job and which tasks it takes over, the trigger, every system it reads and writes, the personal data at each step, which steps a person approves, what happens when the model is wrong, and the cost ceiling. That page becomes the SOW deliverables, the DPA annex and the sub-processor list ([chapter 29](29-legal-contracts-for-builders.md)), and it is where you notice that a "simple" email responder needs read access to a whole mailbox.

## Spreadsheets as a database

Google Sheets is a fine MVP data store for low volume, and a privacy liability if you forget what it is:

- Anyone with edit access to the sheet has all the data, version history included. Share it with the service account and named people only, never "anyone with the link".
- Store the minimum (do you need the full phone number, or the last four digits?), and add a **deletion path**: when a caller or user asks for erasure, a flag column triggers a workflow that removes the row *and* the execution logs, and alerts a human ([10](10-privacy-and-gdpr.md)).
- Cell values that start with `=`, `+`, `-` or `@` are executed as formulas when someone exports to CSV and opens it (**CSV / formula injection**). Prefix user-supplied text with `'` before writing it.

## Google integrations: OAuth scopes and Apps Script

- **Least-privilege Gmail scopes.** `gmail.send` is a *sensitive* scope; `gmail.readonly`, `gmail.modify`, `gmail.compose` and full `https://mail.google.com/` access are *restricted* ([Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)). A workflow that only sends confirmations needs `gmail.send`, not mailbox access. Restricted scopes in a public app need Google's verification and, if the data is stored or sent to servers, a security assessment.
- **Refresh tokens that expire.** A Google OAuth app with user type *External* in *Testing* status gets refresh tokens that expire after 7 days (unless it asks only for basic profile scopes); any refresh token also stops working after six months unused, on revocation, and on a password change when it holds Gmail scopes ([Google OAuth](https://developers.google.com/identity/protocols/oauth2)). For a client, create the OAuth client in the client's Google Cloud project; with a Google Workspace or Cloud Identity organisation it can be *Internal*, which avoids the testing-mode expiry and the public verification process ([Google Cloud help](https://support.google.com/cloud/answer/15549945)).
- **Sheets API quotas:** 300 read and 300 write requests per minute per project, and 60 per minute per user per project ([Sheets limits](https://developers.google.com/workspace/sheets/api/limits)). Batch reads and writes; a loop that writes one row per request hits the limit fast.
- **Push changes from Sheets with Apps Script, authenticated.** The Sheets trigger nodes poll and re-read; an installable `onEdit` trigger that posts only the changed row to a webhook is faster and cheaper. Do it safely:
  - Keep the webhook URL and shared secret in **Script Properties** (`PropertiesService.getScriptProperties()`), not in the code; anyone with edit access to the sheet can open the script ([Apps Script properties](https://developers.google.com/apps-script/guides/properties)).
  - Send the secret in a header (`x-webhook-secret`), check it in n8n with Header Auth, and filter in the script (sheet name, column, value) so only meaningful edits fire.
  - Installable triggers run as the account that created them ([installable triggers](https://developers.google.com/apps-script/guides/triggers/installable)); create them from a client-owned account, not your personal one. The edit event's `user` field is only sometimes available, so don't use it for authorisation.
  - Point the script at the **production** webhook URL (`/webhook/...`); the test URL (`/webhook-test/...`) only works for 120 seconds while the editor is listening ([n8n webhook docs](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/workflow-development)).
- **Sending limits.** Google Workspace allows 2,000 messages per user per day (500 on trial accounts), and Google says limits can change without notice ([Workspace sending limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace)). Automated mail belongs on a separate sending subdomain with its own SPF, DKIM and DMARC ([chapter 18](18-domains-dns-and-email.md)).

## Other callers: chat apps, voice agents, test URLs

- **Telegram:** set the webhook with a `secret_token`; Telegram then sends it in the `X-Telegram-Bot-Api-Secret-Token` header on every update, and your workflow rejects requests without it ([Bot API setWebhook](https://core.telegram.org/bots/api#setwebhook)). The bot token itself is a credential: a `setWebhook` URL pasted into a ticket or a shared doc leaks it. A bot has one webhook, so switching between test and production URLs breaks the other.
- **Voice and chat agent platforms that call your workflow as a tool** (for example ElevenLabs agents with webhook tools) let you send custom headers and store the token as a workspace secret ([ElevenLabs server tools](https://elevenlabs.io/docs/agents-platform/customization/tools/server-tools)). Use Header Auth on the n8n side; an agent tool endpoint without auth is as public as a webhook in frontend code.
- **Test URLs are not production.** Remove `/webhook-test/` URLs from every caller before launch, and keep production webhook paths out of screenshots and tutorials.

## The HTTP Request node

- **Auth in a credential, not a parameter.** Use a Header Auth (or the service's predefined) credential for `Authorization: Bearer ...`; a token typed into the URL, a header field or an expression ships with every workflow export ([credentials and exports](#credentials-and-workflow-exports)).
- **Method semantics matter for data.** `PUT` replaces a whole record, so fields you leave out may be cleared; `PATCH` updates only what you send. Read the API's docs before choosing.
- **Retries and duplicates.** "Retry on fail" on a `POST` can create the same record or send the same message twice. Use the API's idempotency key where it has one, or check before creating.
- **A URL built from user or model input is an SSRF risk.** If any part of the URL comes from a form, an email or a model, restrict it to an allowlist of hosts and block private and metadata addresses ([chapter 19](19-more-attack-surfaces.md#fetching-urls-on-the-server-ssrf), [chapter 09, section 4](09-ai-features.md#4-tool-and-function-calls)).
- **Paginate with a limit,** and cap the response size you keep in the execution.

## Web scraping from workflows

Fetching pages with the HTTP Request node, or through a reader or crawling API, is easy. Whether you may is a separate question:

- **robots.txt is a request, not a permission system.** RFC 9309 says its rules "are not a form of access authorization" ([RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html)); respecting it is basic etiquette, and ignoring it weakens any later argument that you acted in good faith. Read the site's terms of service too; many forbid automated access.
- **Scraped personal data is still personal data.** Privacy authorities from several countries said in a joint statement that publicly accessible personal data is still protected by privacy law ([joint statement, 2023](https://www.priv.gc.ca/en/opc-news/speeches/2023/js-dc_20230824/)). The Dutch authority's 2025 guidance says scraping by private organisations almost always involves personal data, that in practice only legitimate interest can serve as a lawful basis, and that publishing something is not consent to its reuse ([Autoriteit Persoonsgegevens](https://www.autoriteitpersoonsgegevens.nl/documenten/handreiking-scraping-door-particulieren-en-private-organisaties)). If you collect personal data from sites, GDPR Art. 14 notice duties apply ([chapter 17](17-privacy-policy-and-terms.md)).
- **Be gentle:** identify your client in the user agent, rate-limit, cache, and stop when asked.
- **A scraping or reader API is a processor** of whatever you send it; list it like any other vendor.

## When you run automations for clients: the paperwork

If you build or operate a workflow that processes a client's customers' data, **you are the client's processor** under GDPR Art. 28, and a written data processing agreement is legally required, not optional. Use [`templates/dpa-checklist.md`](../templates/dpa-checklist.md) to check one, and list every tool in the chain (n8n host, AI provider, voice provider, Google) in the sub-processor annex, marking which ones the client contracts with directly. The MSA, SOW, DPA and the rest of the paperwork are covered in [chapter 29](29-legal-contracts-for-builders.md) and [`docs/legal/`](legal/README.md).

## Checklist

- [ ] Browser talks only to your proxy; the workflow URL is a secret on the server
- [ ] Every production webhook has auth: Header Auth from your proxy, signature checks for third parties
- [ ] No secret literal in any node, expression or exported JSON; constant-time comparisons
- [ ] Session, IP and global daily limits in front of anything that costs money
- [ ] Self-hosted: encryption key backed up, editor behind auth + MFA, env access blocked, unused features off, patched
- [ ] Execution data pruned to match the privacy policy
- [ ] Deletion requests remove the data everywhere, including logs and sheets
- [ ] A DPA with every client whose customers' data flows through your workflows
- [ ] The hosting model fits the tool's licence (for n8n: the client's own instance, not one you host as a service)
- [ ] Supabase or other vector tables: RLS on, no `USING (true)` policies, tenant set by the workflow, not by the model
- [ ] Google OAuth client in the client's project, narrowest scopes, not stuck in Testing; Apps Script secrets in Script Properties
- [ ] Telegram webhooks set with a `secret_token`; agent tool calls authenticated; no `/webhook-test/` URLs in production callers
- [ ] Scraping respects robots.txt and terms, and personal data from it has a lawful basis

## Further reading

n8n docs: Webhook node authentication, [security environment variables](https://docs.n8n.io/hosting/configuration/environment-variables/security/), [execution data](https://docs.n8n.io/deploy/host-n8n/configure-n8n/scaling/manage-execution-data), [task runners](https://docs.n8n.io/deploy/host-n8n/configure-n8n/set-up-task-runners), [Sustainable Use License FAQ](https://docs.n8n.io/n8n-community-license/community-license/license-faq) · OWASP Cheat Sheets: Secrets Management, CSV Injection · GDPR Arts. 14, 28 · RFC 9309 · [Chapter 08](08-webhooks.md) · [Chapter 29](29-legal-contracts-for-builders.md)

---

[← More attack surfaces](19-more-attack-surfaces.md) · [Contents](../README.md#contents) · [Advanced Supabase, Vercel, Cloudflare →](21-advanced-platforms.md)
