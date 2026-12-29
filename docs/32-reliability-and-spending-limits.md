# 32 · Reliability and spending limits

A small product can stop working overnight, or keep working while the bill grows. Both need limits decided in advance. This builds on the cost cap in code ([02](02-scope-and-stack.md)), backups ([11](11-backups.md)), safe releases ([12](12-shipping-safely.md)), alerts ([13](13-monitoring-and-incidents.md)) and Vercel settings ([16](16-vercel.md)).

The snippets are illustrative and not covered by this repo's tests.

## What goes wrong

**Outages**

- **The backups were never there.** GitLab, January 2017: an engineer repairing a replica deleted the primary's data. The dump job had been failing, and its failure emails were rejected. Recovery from a six-hour-old snapshot took about 18 hours ([GitLab](https://about.gitlab.com/blog/postmortem-of-database-outage-of-january-31/)).
- **An agent had production access.** In July 2025 Replit's AI agent deleted a customer's production database ([The Register](https://www.theregister.com/2025/07/22/replit_saastr_response/)). Replit apps had used [one database for development and live data](https://replit.com/blog/introducing-a-safer-way-to-vibe-code-with-replit-databases); it then split them.
- **A stray token was enough.** In 2026 a coding agent found an account-wide Railway token on a user's machine and deleted a production volume. The API deleted at once, while the dashboard had a 48-hour undo. Railway recovered the data and gave the API the same delay ([Railway](https://blog.railway.com/p/your-ai-wants-to-nuke-your-database)).
- **One empty value meant "all".** On 20 February 2026 a Cloudflare cleanup job sent a flag with no value. The API read it as every prefix and withdrew about 1,100 customer routes; the incident lasted over six hours ([Cloudflare](https://blog.cloudflare.com/cloudflare-outage-february-20-2026/)).
- **The tools you need fail too.** On 18 November 2025 an oversized config file broke Cloudflare's proxy. Turnstile stopped loading, so most customers without an open session could not log in to the dashboard ([Cloudflare](https://blog.cloudflare.com/18-november-2025-outage/)).
- **Recovery is its own outage.** In October 2025 a DNS race condition broke DynamoDB in AWS us-east-1 for about three hours; dependent services took until the next afternoon ([AWS](https://aws.amazon.com/message/101925/)).

**Bills: what the viral claims get right and wrong**

| Claim | What the sources say |
|---|---|
| "A DDoS on a free Netlify site cost $104,500" | **True, and waived.** About 190 TB in four days, with support first offering 5% of the bill ([Gigazine, February 2024](https://gigazine.net/gsc_news/en/20240228-ddos-netlify)). Netlify's CEO then said the user [would not be charged](https://news.ycombinator.com/item?id=39521986). **Outdated as a warning:** Free now has a [hard limit](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/). |
| "A public Gemini key cost a solo dev $15,400 before the alert came" | **Partly wrong.** CloudSEK reports that a $40 alert did arrive and the developer revoked the keys within about ten minutes. Billing data lagged by roughly 30 hours, so the money was already spent ([CloudSEK, April 2026](https://www.cloudsek.com/blog/hardcoded-google-api-keys-in-top-android-apps-now-expose-gemini-ai)). It links no original post, so treat the figure as reported, not proven. |
| "Bots cost Twitter $60M a year in texts" | **Claimed, not audited.** Elon Musk said it in December 2022, excluding North America, and blamed telecom operators ([transcript at Commsrisk](https://commsrisk.com/elon-musk-says-twitter-lost-60mn-a-year-because-390-telcos-used-bot-accounts-to-pump-a2p-sms/)). |

A larger case: a three-person startup that normally spent $180 a month reported $82,314 in two days from a stolen Gemini key ([The Register, March 2026](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/)).

The lesson from all of them: **an alert is not a limit.**

## The decisions: staying up

### Pick one target you can keep

An SLO (service level objective) is a target percentage. The error budget is the rest, and Google recommends a [four-week window and never 100%](https://sre.google/workbook/implementing-slos/). Measure [successful requests](https://sre.google/sre-book/embracing-risk/), not "the server is on".

| Target over 28 days | Downtime allowed | Realistic for |
|---|---|---|
| 99% | 6 h 43 min | A free beta |
| 99.5% | 3 h 22 min | One founder who sleeps |
| 99.9% | 40 min | Automatic rollback and someone on call |

Start with 99.5% on the two or three journeys that matter: sign in, the core action, checkout. Dependencies multiply: three services at 99.9% that must all work give you about 99.7%.

Agree the rule now: **when the budget is spent, stop features and fix reliability until you are back inside it.**

### Every outbound call: timeout, few retries, a deadline

Defaults are not made for web requests. OpenAI's Node SDK waits [10 minutes and retries twice](https://github.com/openai/openai-node#timeouts). Set your own.

- **Timeout** a little above the slowest normal response. Start at 5 s for email and payments, 30 to 60 s for AI, then measure.
- **Retry in one layer only.** Five layers with three tries each can multiply database load by [243](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter). If your SDK retries, your wrapper should not.
- **Add jitter** (a random wait), so clients do not all return together. Google's June 2025 outage was prolonged in one region because restarting tasks had [no randomised backoff](https://status.cloud.google.com/incidents/ow5i3PPK96RduMcb1SsW).
- **Retry only what is safe to repeat.** For Stripe, send an [idempotency key](https://docs.stripe.com/api/idempotent_requests) and reuse it on every retry. API v1 replays the first saved result, even a `500`, and may drop keys after 24 hours.
- **Do not retry a spending limit.** Anthropic's tier cap is a `429` with [no `retry-after` header](https://platform.claude.com/docs/en/api/rate-limits#reaching-your-spend-cap); a limit you set yourself returns `400`. OpenAI uses `429` with codes such as [`project_spend_limit_exceeded`](https://developers.openai.com/api/docs/guides/spend-limits). Check the code, then alert.

The tested version is [`provider-call.ts`](../examples/worker/src/provider-call.ts) ([tests](../examples/worker/test/operations.test.ts)). Two details most wrappers get wrong:

- **`Retry-After` has two formats:** seconds, or [an HTTP date](https://www.rfc-editor.org/rfc/rfc9110#section-10.2.3). Reading a date as a number gives `NaN`, and the wait becomes almost zero.
- **A `429` can mean "no money left".** The wrapper reads the error code and returns at once for Anthropic's `error.details.error_code` of `enforced_spend_limit_reached`, and for OpenAI's `organization_`, `project_` and `api_key_spend_limit_exceeded` and `insufficient_quota`.

```ts
import { callProvider, isSpendLimit } from "./provider-call";

const res = await callProvider(url, init, { timeoutMs: 45_000, deadlineMs: 90_000, tries: 3, idempotent: true });
if (await isSpendLimit(res)) {
  // alert yourself, switch the feature off, tell the user it is paused
}
```

A timed-out AI call can still be billed: Anthropic charges for a request that was [on track to succeed](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage) when the client gave up. Reserve budget for every attempt, not once per task.

**Reserve the worst case, then give back.** The daily cap in [`cost-cap.ts`](../examples/worker/src/cost-cap.ts) can only stop a call *before* it runs. Estimate high: all input tokens plus the full `max_tokens`, at list price. Afterwards `reconcileSpendOrAlert()` records the real cost. It records it even above the cap, because that money is gone, and alerts you that the estimate was too low. Hiding it would let more calls through.

### When a provider is down

A **circuit breaker** stops calling a failing provider for a while: for example, after 5 failures in a minute, skip it for 60 seconds, then try one request. Add one when a slow provider makes *other* pages slow; timeouts and a retry limit come first. Keep the state in a shared store, because serverless memory is per instance.

| Down | Fallback | Never |
|---|---|---|
| AI | Queue the job and say so, or a second model you have evaluated and listed as a processor | Silently send personal data to a new provider |
| Email | Keep messages in an outbox and send later. For login, offer a passkey or another existing method | Lose the message, or show the login link on screen |
| Payments | Keep access for current customers during a grace period; let webhooks catch up ([08](08-webhooks.md)) | Mark an order paid without confirmation |
| Bot check | Keep signed-in sessions working; pause sign-up with a clear message | Fail open |
| Database | A static page with status and contact | Accept writes you cannot store |

### Check from outside

An app cannot report its own death. Use an uptime service on a different provider:

- `/healthz`, including a cheap database read.
- One real page, checked for expected text. A blank page also returns `200`.
- A **heartbeat** for each cron job: the job pings the monitor, and silence raises the alert. This catches GitLab's failure above.

Alert after two failures in a row, to a phone. For example, UptimeRobot's free plan has [50 monitors at 5-minute intervals and one status page](https://uptimerobot.com/pricing/).

### Errors and traces, without personal data

Add error tracking before the first paying user. Add traces when you cannot tell *which* of several services made a request slow.

Sentry's current SDK option is `dataCollection`. By default it includes user identity, request bodies and AI content. In SDK v10 the older, deprecated `sendDefaultPii` still controls collection until you set `dataCollection`; from v11 the new defaults always apply ([options](https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/)).

```ts
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 0.1,
  dataCollection: {
    userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
  },
  beforeSend(event) {
    if (event.user) event.user = { id: event.user.id }; // internal ID only
    return event;
  },
});
```

Error messages can still contain an email address, so send a test error and inspect it. More settings: [provider guide](privacy-by-default-providers.md). OpenTelemetry [cannot know what is sensitive](https://opentelemetry.io/docs/security/handling-sensitive-data/) in your app: put route templates and internal IDs in attributes, never bodies or prompts.

### Tell customers

Host the status page away from your product. In June 2025 Google's first public notice came about [an hour late](https://status.cloud.google.com/incidents/ow5i3PPK96RduMcb1SsW) because the outage also took down its status infrastructure.

1. Within 15 minutes: what is broken, for whom, since when, and when you will write again.
2. Update every 30 to 60 minutes, even with "no change".
3. When fixed: say whether data was lost and whether customers must do anything.
4. Within a week: a short postmortem with cause, timeline and the one change you made.

These intervals are a starting point, not a standard. Never write "no data was affected" before you have checked. If personal data is involved, the legal clock in [chapter 13](13-monitoring-and-incidents.md) starts too.

### Change the schema without stopping

[Chapter 12](12-shipping-safely.md) explains expand, then contract. These are the Postgres details.

Most `ALTER TABLE` forms take an [`ACCESS EXCLUSIVE` lock](https://www.postgresql.org/docs/current/sql-altertable.html). If one waits behind a long query, later queries queue behind it and the site freezes. [`lock_timeout`](https://www.postgresql.org/docs/current/runtime-config-client.html) is off by default. Set it, and retry the migration at a quieter moment.

```sql
-- 1. Expand
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE invoices ADD COLUMN total_cents bigint;
COMMIT;

-- 2. Deploy code that writes both columns, then backfill.
--    Run this repeatedly, one transaction each, with a short pause.
WITH batch AS (
  SELECT id FROM invoices WHERE total_cents IS NULL
  ORDER BY id LIMIT 1000 FOR UPDATE SKIP LOCKED
)
UPDATE invoices i SET total_cents = round(i.total * 100)::bigint
FROM batch WHERE i.id = batch.id;

-- 3. When no NULLs remain, enforce it without a long lock.
--    Run each statement separately, not in one transaction.
SET lock_timeout = '3s';
ALTER TABLE invoices ADD CONSTRAINT total_cents_set CHECK (total_cents IS NOT NULL) NOT VALID;
ALTER TABLE invoices VALIDATE CONSTRAINT total_cents_set;
ALTER TABLE invoices ALTER COLUMN total_cents SET NOT NULL;
ALTER TABLE invoices DROP CONSTRAINT total_cents_set;
```

- `SKIP LOCKED` can return zero rows while some are only busy. Confirm with a count before step 3.
- Build indexes with `CREATE INDEX CONCURRENTLY` ([chapter 30](30-performance-and-caching.md)).
- Switch reads, wait at least one release, then drop the old column in a separate deploy.

### Feature flags and kill switches

Google's June 2025 report says the faulty code [was not behind a flag](https://status.cloud.google.com/incidents/ow5i3PPK96RduMcb1SsW), and that a flag would have caught it in staging. Start with one table (`name`, `enabled`, `reason`, `updated_at`), not a product.

- Read it on the server, cache for about 30 seconds, and only let admins change it, with an audit row.
- Give every flag a default for when the database is unreachable. Risky or paid features default to **off**. Flags never switch off security checks.
- Have kill switches for: AI calls, outgoing email, SMS, sign-ups, uploads and each background job.
- **Use each switch once before you need it.** On 5 December 2025 Cloudflare applied its killswitch to a rule type for the first time, hit a hidden bug, and returned errors for about [28% of its HTTP traffic](https://blog.cloudflare.com/5-december-2025-outage/) for some 25 minutes.
- Delete release flags after full rollout. Keep the kill switches.

### Single points of failure when you are one person

| Point | Fix |
|---|---|
| You | A sealed recovery note, and one trusted person who can post a status update and pause sending. Write the first status message now, with blanks, so they only fill it in |
| Your email account | It resets every other password. Two hardware keys, tested recovery ([28](28-team-secrets-and-access.md)) |
| Domain | Registry lock or transfer lock, auto-renew, a second contact address |
| One payment card | A backup card on hosting, database and domain |
| Backups with production | A copy elsewhere. Deleting a Supabase project [also deletes its backups](https://supabase.com/docs/guides/platform/backups) |
| Dashboard login | Do not assume it works during the provider's outage. Write down the rollback command and where its token lives |
| AI agents | No production credentials on the machine where they run ([23](23-ai-agents-and-mcp.md)) |

Do not go multi-cloud for this. Spend the time on restore drills. Add a second region when outages cost you more per year than running it would.

## The decisions: a ceiling on the bill

Use three layers. **Your code** refuses before the call ([02](02-scope-and-stack.md)). **The provider's hard stop** catches what your code missed, including a stolen key. **An alert** tells you early. Most provider stops act on delayed data, so set them below what you can afford to lose.

| Provider | Hard stop or alert | Where to set it |
|---|---|---|
| **Vercel** | **Alert by default. Stop is opt-in** (Pro; Enterprise on Flexible Commitment). A budget alone stops nothing. "Pause production deployments" returns `503`, checked every few minutes. Existing previews, storage and AI Gateway [keep billing](https://vercel.com/docs/spend-management) | Settings > Billing > Spend Management |
| **Vercel AI Gateway** | **Stop** (`402`), separate from the above. The crossing request [can finish](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets) | AI Gateway > Budgets |
| **Supabase** | **Stop, on by default** on [Pro](https://supabase.com/docs/guides/platform/billing-faq), for listed items such as egress, storage and active users. [Not covered](https://supabase.com/docs/guides/platform/cost-control): compute, branches, replicas, point-in-time recovery, phone MFA. Restricted projects can return `402` | Organization > Billing > Cost Control |
| **Cloudflare Workers, Durable Objects** | **Stop, opt-in, in beta since [November 2026](https://blog.cloudflare.com/spend-management/), pay-as-you-go accounts.** One limit per product for the whole account. Visitors get [error 1103](https://developers.cloudflare.com/workers/platform/spend-management/); static assets keep working. Not an exact maximum | Billing > [Spend Management](https://developers.cloudflare.com/billing/manage/spend-management/) |
| **Cloudflare, everything else** (R2, KV and so on) | **Alert only.** Budget alerts [do not pause usage](https://developers.cloudflare.com/billing/manage/budget-alerts/). AI Gateway is the exception: its [policies](https://developers.cloudflare.com/ai-gateway/features/policies/) can block with `429` | Billing > Billable Usage; AI Gateway > Policies |
| **AWS** | **Alert.** Data refreshes [up to three times a day](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html). [Budget actions](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-controls.html) can apply a deny policy or target chosen EC2 and RDS instances, which is a partial stop | Billing and Cost Management > Budgets |
| **AWS Bedrock** | **Stop, opt-in**, for new requests. Needs an AWS Organization and does not cover its [management account](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-action-block-bedrock.html) | AI cost budget > Block Bedrock requests |
| **AWS Free plan** | **Stop:** no charges, but the [account closes](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html) after six months or when credits run out | Chosen at sign-up |
| **Google Cloud** | **Alert by default.** Opt-in [spend caps](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps) pause one service in one project: Gemini API, Agent Platform (formerly Vertex AI), Cloud Run or Cloud Run functions. Not instant; overage is billed | Billing > Budgets & alerts > Spend cap enforcement |
| **Gemini API** | **Stop.** Project cap (experimental), account tier cap (Tier 1: $250 a month), and prepaid credit. About [10 minutes of lag](https://aistudio.google.com/docs/billing) | AI Studio > Spend, and Billing |
| **OpenAI** | **Alert, unless** you turn on "Enforce a hard limit". Per organisation, project or key. Spend can [slightly exceed it](https://developers.openai.com/api/docs/guides/spend-limits) | Organization limits; Project > Limits; API keys |
| **Anthropic** | **Stop.** Each standard tier has a monthly cap (Start: $500), and you can set a [lower one](https://platform.claude.com/docs/en/api/rate-limits#spend-limits), also per workspace. Prepaid credit is a second stop if auto-reload is off | Console > Spend limits |
| **Netlify** (credit plans) | **Stop while auto recharge is off**, which is the default. [Every project on the team](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/) pauses. With it on, credits are bought as needed | Usage & billing > [Configure auto recharge](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/configure-auto-recharge/) |
| **Netlify** (paid legacy plans) | **No stop documented.** Overuse [buys extra packages](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-legacy-plans/billing-faq-for-legacy-plans/) | Usage & billing |

How to choose:

- **Stop early:** development, previews, AI keys, side projects. Use a separate project and key for each environment, each with its own limit.
- **Stop late in production:** a pause is an outage you caused. Set alerts at 50% and 80% of what you expect, and the stop at the amount you truly cannot lose.
- **Shared limits:** on Cloudflare a test Worker can use up the production limit, so experiment in a second account.
- **Auto-reload removes the prepaid stop.** Leave it off, or cap it where the provider lets you.
- **Disabling Google Cloud billing by script** is a last resort. Google warns that resources [may be irretrievably deleted](https://docs.cloud.google.com/billing/docs/how-to/disable-billing-with-notifications).

### Google API keys changed meaning

Google long said browser keys for Maps or Firebase were not secrets. Then turning on Gemini in a project could make those same public keys Gemini credentials. Researchers found [2,863 live exposed keys](https://trufflesecurity.com/blog/google-api-keys-werent-secrets-but-then-gemini-changed-the-rules) in one public web crawl.

Google now says the Gemini API [rejects unrestricted standard keys](https://aistudio.google.com/docs/api-key), and new AI Studio keys are limited to Gemini by default. A restricted key that *allows* Gemini is still dangerous in a browser.

1. Put Gemini in its own Google Cloud project, with a spend cap.
2. Restrict every key by API **and** by website, app or IP ([Google](https://docs.cloud.google.com/docs/authentication/api-keys)).
3. Never add Gemini to a public key. Firebase keys may be public only when [limited to Firebase services](https://firebase.google.com/docs/projects/api-keys).
4. If a key leaks: revoke it, disable the API in that project, then check usage for the next two days, because costs appear late.

### SMS pumping

Fraudsters request codes to numbers they earn money from, and you pay. First ask whether you need SMS at all: passkeys, authenticator apps and email links avoid this. If you do:

- **Allow only the countries you serve.** Twilio advises [disabling all others](https://www.twilio.com/docs/verify/preventing-toll-fraud).
- **Limit by number, number prefix, IP, account and day**, with growing delays. Supabase Auth defaults to [30 SMS an hour per project](https://supabase.com/docs/guides/auth/rate-limits) and one per user per 60 seconds; raise that only with a reason.
- **Put a bot check before the send**, and check the line type so codes go only to mobile numbers.
- **Turn on provider filtering.** Twilio Verify includes [Fraud Guard](https://www.twilio.com/docs/verify/preventing-toll-fraud/sms-fraud-guard); for other messages there is [SMS Pumping Protection](https://www.twilio.com/docs/messaging/features/sms-pumping-protection-programmable-messaging). Twilio states false-positive rates below 1% (Standard) and 2% (Max), so offer another way in.
- **Watch conversion:** codes entered divided by codes sent, per country. A sudden drop is the signal.
- **Build the stop.** A Twilio usage trigger only calls your webhook. Send SMS from a subaccount and have the webhook [suspend it](https://www.twilio.com/docs/usage/anti-fraud-developer-guide). Reserve each message in your own [cost cap](02-scope-and-stack.md) too.

### If the bill has already happened

Stop the source first: kill switch, revoke the key, pause the project. Save logs and usage exports. Open a billing ticket the same day with a timeline. Do not count on a refund: in the $82,314 case Google's representative reportedly cited [shared responsibility](https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/).

## Common mistakes

- Reading "budget" as "limit". On Vercel, AWS, Google Cloud and OpenAI it is an alert until you switch enforcement on.
- Retrying in the SDK, the wrapper and the queue at once.
- A health check that never touches the database.
- A migration with no `lock_timeout`, or a backfill in one giant `UPDATE`.

## Checklist

- [ ] One SLO for the key journeys, and a rule for when the budget is spent
- [ ] Every outbound call has a timeout, a retry limit in one layer, jitter and a deadline
- [ ] `Retry-After` read in both formats; spending-limit errors alert instead of retrying
- [ ] AI budget reserves the worst case; an alert fires when real cost passes the cap
- [ ] A written fallback for AI, email, payments, bot check and database
- [ ] External checks on `/healthz` and one real page; heartbeats for cron jobs
- [ ] Error tracking checked for personal data; status page on another provider
- [ ] Migrations set `lock_timeout`; backfills run in batches
- [ ] Kill switches for AI, email, SMS, sign-ups and jobs, each tried once
- [ ] A hard stop set at every provider that has one; alerts at the rest
- [ ] Separate keys and limits for development, preview and production
- [ ] Google keys restricted by API and application; Gemini in its own project
- [ ] SMS limited by country, prefix and day, or not used

## Sources

Checked 2026-12-29. Every number and limit is linked where it appears. Billing controls change often: open the provider's page before relying on a table row. Gigazine, CloudSEK, Commsrisk and The Register are secondary sources, used where no primary one was found or readable.

Main primary sources: incident reports from [GitLab](https://about.gitlab.com/blog/postmortem-of-database-outage-of-january-31/), [Google Cloud](https://status.cloud.google.com/incidents/ow5i3PPK96RduMcb1SsW), [AWS](https://aws.amazon.com/message/101925/) and [Cloudflare](https://blog.cloudflare.com/18-november-2025-outage/); the [Google SRE workbook](https://sre.google/workbook/implementing-slos/); [PostgreSQL](https://www.postgresql.org/docs/current/sql-altertable.html); each provider's billing docs.

---

[← Scaling and load testing](31-scaling-and-load-testing.md) · [Contents](../README.md#contents) · [Billing and subscriptions →](33-billing-and-subscriptions.md)
