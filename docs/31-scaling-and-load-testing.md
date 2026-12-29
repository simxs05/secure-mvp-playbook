# 31 · Scaling: background jobs, load tests and more servers

Indexes, connection pools and caching come first and are in [chapter 30](30-performance-and-caching.md). This chapter is for what comes after: work that is too slow for a request, proof that the app holds, and more machines. Every step has a signal. Take the step when you see the signal.

The snippets are illustrative and not covered by the repo's tests.

## What goes wrong

- **Retries finish off a struggling system.** On 16 March 2017 Square's payments were down for almost two hours. Its authentication service retried a Redis transaction [up to 500 times with no backoff](https://developer.squareup.com/blog/incident-summary-2017-03-16), which overloaded Redis. The rush of logins afterwards then jammed 2FA texts.
- **The queue delivers twice.** Two workers get one message and the customer gets two emails, or two charges.
- **The first limit is one nobody looked at.** Supabase's built-in email sender allows [2 auth emails per hour, on every plan](https://supabase.com/docs/guides/auth/rate-limits). A launch with email sign-up stops at the third person.

## 1. What 1,000 people at once means

"1,000 users" is not a load figure. These are:

- **Requests per second (RPS)** = active users × requests per action ÷ seconds between actions.
- **Work in progress** = RPS × seconds each request takes. This decides how many connections and instances you need.

Worked example. The inputs are assumptions; replace them with yours.

| Situation | Arithmetic | Result |
|---|---|---|
| Everyone opens the app within a minute, 5 dynamic requests each | 1,000 × 5 ÷ 60 | 83 RPS |
| Same, within 10 seconds (a push notification) | 1,000 × 5 ÷ 10 | 500 RPS |
| Steady use, one action every 10 s, 2 requests each | 1,000 × 2 ÷ 10 | 200 RPS |
| Database at 200 RPS, 3 queries per request, **5 ms** each | 600 × 0.005 | 3 connections busy |
| Same, but each query takes **200 ms** | 600 × 0.2 | 120 connections busy |
| Everyone starts one 20-second AI call within a minute | 1,000 ÷ 60 × 20 | 333 calls in flight |

A Supabase Micro database has [60 connections and a default pool of 15](https://supabase.com/docs/guides/platform/compute-and-disk). With fast queries it copes. With 200 ms queries, 15 connections finish 75 queries a second, which is 25 RPS. One missing index is an eightfold shortfall, and more web servers would make it worse.

**D1 is stricter:** one database [runs one query at a time](https://developers.cloudflare.com/d1/platform/limits/), so 1 ms queries give at most 1,000 a second and 100 ms queries give 10.

The AI row is why slow work belongs in a queue: check whether your provider allows 333 calls at once.

## 2. Platform limits to know first

| | Vercel | Supabase | Cloudflare Workers |
|---|---|---|---|
| Time limit | [Hobby 300 s. Pro 300 s by default, 800 s maximum, 1,800 s in beta](https://vercel.com/docs/functions/configuring-functions/duration) | Edge Functions: [150 s Free, 400 s paid; first response within 150 s](https://supabase.com/docs/guides/functions/limits) | HTTP: [no limit while the client is connected](https://developers.cloudflare.com/workers/platform/limits/). Cron and queue consumers: 15 min |
| CPU and memory | [2 GB Hobby, 4 GB Pro](https://vercel.com/docs/functions/limitations) | [2 s CPU, 256 MB](https://supabase.com/docs/guides/functions/limits) | [10 ms CPU Free; 30 s default, 5 min maximum Paid; 128 MB](https://developers.cloudflare.com/workers/platform/limits/) |
| Concurrency | ["Scales automatically"](https://vercel.com/docs/functions/limitations), no number published there. Beyond capacity: [503 `FUNCTION_THROTTLED`](https://vercel.com/docs/errors/function_throttled) | [Micro 60 direct, 200 pooler clients. Large 160 and 800](https://supabase.com/docs/guides/platform/compute-and-disk). Realtime: [200 connections Free, 10,000 Pro](https://supabase.com/docs/guides/realtime/limits) | [No general RPS limit](https://developers.cloudflare.com/workers/platform/limits/). Free stops at 100,000 requests a day |
| Paid entry | [$20/month, includes $20 usage](https://vercel.com/docs/plans/pro-plan) | [$25/month, includes $10 compute](https://supabase.com/pricing) | [$5/month, includes 10M requests](https://developers.cloudflare.com/workers/platform/pricing/) |

Functions scale out and databases don't. On these stacks the database, or a third-party API, is nearly always the first wall.

## 3. Background jobs

**Signal:** a request regularly takes over 2 seconds, calls a slow or rate-limited provider, or does something the user need not wait for.

Good candidates: AI calls, email, PDF and image processing, imports, exports, webhook processing, syncs. Keep in the request: permission checks, validation, and anything the next screen needs.

The pattern: validate, save a `jobs` row, put its ID on the queue, answer `202` with the ID. A worker does the job and updates the row. The browser reads the row.

`waitUntil()` is not a queue. On Workers it allows [up to 30 seconds after the response](https://developers.cloudflare.com/workers/platform/limits/), and nothing retries lost work. Use it for things you can afford to lose.

### Which queue

| Option | Choose it when | Know this | Price |
|---|---|---|---|
| [Supabase Queues](https://supabase.com/docs/guides/queues) (pgmq) | Your data is in Supabase. **Default there** | You pull messages, usually from a [scheduled Edge Function](https://supabase.com/docs/guides/functions/schedule-functions). Job row and message commit together. Adds load to Postgres | Your existing database |
| [Cloudflare Queues](https://developers.cloudflare.com/queues/platform/limits/) | You are on Workers. **Default there** | 128 KB messages, up to 250 concurrent consumers, 15 min each, built-in dead-letter queue | [1M operations/month included, then $0.40/M](https://developers.cloudflare.com/queues/platform/pricing/); about 3 per message |
| [Cloudflare Workflows](https://developers.cloudflare.com/workflows/reference/limits/) | Several steps, waits, approvals | Each step is retried and its result saved | [500,000 steps/month included, then $0.80 per 100,000](https://developers.cloudflare.com/workflows/reference/pricing/) |
| [Vercel Queues](https://vercel.com/docs/queues) | You are on Vercel and accept a beta | **Beta.** Messages last 24 h by default, 7 days maximum | [1M operations included on Hobby, then $0.60 to $0.96/M](https://vercel.com/docs/queues/pricing) |
| [Vercel Workflows](https://vercel.com/docs/workflows) | Multi-step work on Vercel | [Generally available](https://vercel.com/blog/a-new-programming-model-for-durable-execution) | [$0.02 per 1,000 events](https://vercel.com/docs/workflows/pricing) plus storage and compute |
| [Inngest](https://www.inngest.com/pricing), [Trigger.dev](https://trigger.dev/pricing) | You want retries, per-tenant limits and a dashboard ready made | One more processor that sees job data ([chapter 10](10-privacy-and-gdpr.md)) | Inngest free to 50,000 executions, then $99/month. Trigger.dev from $0, $10 and $50/month plus usage |
| [BullMQ](https://docs.bullmq.io/guide/going-to-production) | You already run servers and Redis | Redis needs persistence and `maxmemory-policy noeviction`. Don't share it with a cache that evicts keys | Redis plus an always-on worker |

### Assume every message arrives twice

Cloudflare Queues promises [at least once](https://developers.cloudflare.com/queues/reference/delivery-guarantees/), and so does [Vercel Queues](https://vercel.com/docs/queues/concepts). Supabase advertises "exactly once", but only [within the visibility window](https://supabase.com/docs/guides/queues). If your worker finishes and crashes before deleting the message, it comes back.

- **Visibility timeout:** how long a message stays hidden after a worker takes it. Set it longer than your slowest job, or extend it while working.
- **Beware `sleep_seconds: 0`.** Supabase's [Edge Function sample](https://supabase.com/docs/guides/queues/consuming-messages-with-edge-functions) reads with 0 and comments that this means "don't wait". The [API reference](https://supabase.com/docs/guides/queues/api) says that parameter **is** the visibility timeout. With 0, two overlapping runs take the same message. Use 60 or more.
- **Idempotency key, twice.** One from the browser, so a double click makes one job. One towards the provider (use the job ID), so a retry makes one charge. Providers forget keys: [Stripe API v1 after at least 24 hours](https://docs.stripe.com/api/idempotent_requests), [Resend after 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys). Record the result yourself too.

Supabase, saving the job and its message in one transaction:

```sql
select pgmq.create('jobs');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  created_by uuid not null,
  kind text not null,
  input jsonb not null,
  idempotency_key text not null,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'done', 'failed')),
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  unique (org_id, created_by, idempotency_key)
);
alter table public.jobs enable row level security;
create policy "read own jobs" on public.jobs for select to authenticated
  using (created_by = (select auth.uid()));

create function public.enqueue_job(
  p_org uuid, p_user uuid, p_kind text, p_input jsonb, p_key text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.jobs (org_id, created_by, kind, input, idempotency_key)
  values (p_org, p_user, p_kind, p_input, p_key)
  on conflict (org_id, created_by, idempotency_key) do nothing
  returning id into v_id;

  if v_id is null then            -- double click or client retry
    select id into v_id from public.jobs
    where org_id = p_org and created_by = p_user and idempotency_key = p_key;
    return v_id;
  end if;

  perform pgmq.send('jobs', jsonb_build_object('job_id', v_id));
  return v_id;                    -- row and message commit together
end $$;
revoke execute on function public.enqueue_job(uuid, uuid, text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.enqueue_job(uuid, uuid, text, jsonb, text)
  to service_role;
```

Your server calls it with the service role, after checking the session and membership. Never take `p_org` or `p_user` from the browser. Keep the queue itself [off the Data API](https://supabase.com/docs/guides/queues/quickstart), which is the default.

### Retries, dead letters and permissions in the worker

- **Back off with jitter.** Wait longer after each failure, plus a random part so that failed jobs don't all return together. Retry in **one** layer only: [three tries at each of five layers is 243 times the load](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/).
- **Retry only what can succeed:** timeouts, 429, 5xx. Fail at once on bad input.
- **Dead-letter queue (DLQ):** where a message goes after its last attempt. Without one, Cloudflare [deletes it permanently](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/). pgmq has no automatic one: after 5 attempts, mark the job `failed` and archive the message. Alert when a DLQ is not empty.
- **The worker must authorise.** It often runs with full database rights, outside RLS. Send only a job ID, load the tenant from your own row, scope every query by it, and check membership again: the user may have been removed since the click.

A Cloudflare consumer with D1, where `jobs` also has `lease_until` and `result`, and `doWork` is yours:

```ts
type Job = { id: string; org_id: string; created_by: string; kind: string; input: string };

export default {
  async queue(batch, env) {
    for (const msg of batch.messages) {
      try {
        await runJob(env, msg.body.jobId);
        msg.ack();
      } catch (err) {
        console.error("job failed", msg.body.jobId, msg.attempts, String(err));
        const ceiling = Math.min(900, 10 * 2 ** (msg.attempts - 1)); // 10s, 20s, 40s... max 15 min
        const held = err instanceof JobHeld ? err.seconds : 0; // wait for the lease, or the retries run out first
        msg.retry({ delaySeconds: held + Math.ceil(Math.random() * ceiling) }); // full jitter
      }
    }
  },
} satisfies ExportedHandler<Env, { jobId: string }>;

class JobHeld extends Error {
  constructor(readonly seconds: number) { super("held by another worker"); }
}

async function runJob(env: Env, jobId: string) {
  const now = Date.now();
  // Claim: one worker wins; a crashed worker's lease expires after 10 minutes.
  const job = await env.DB.prepare(
    `UPDATE jobs SET status = 'running', lease_until = ?1
      WHERE id = ?2
        AND (status = 'queued' OR (status = 'running' AND lease_until < ?3))
      RETURNING id, org_id, created_by, kind, input`,
  ).bind(now + 600_000, jobId, now).first<Job>();

  if (!job) {
    const row = await env.DB.prepare("SELECT status, lease_until FROM jobs WHERE id = ?1")
      .bind(jobId).first<{ status: string; lease_until: number }>();
    if (row?.status === "running") throw new JobHeld(Math.max(0, Math.ceil((row.lease_until - now) / 1000)));
    return; // done, failed or deleted: nothing to do
  }

  try {
    // Check again NOW: the user may have left the organisation since the click.
    const member = await env.DB.prepare(
      "SELECT 1 FROM memberships WHERE org_id = ?1 AND user_id = ?2",
    ).bind(job.org_id, job.created_by).first();
    if (!member) return await finish(env, job.id, "failed", "not_allowed");

    const result = await doWork(env, job, { idempotencyKey: job.id });
    await finish(env, job.id, "done", result);
  } catch (err) {
    await env.DB.prepare("UPDATE jobs SET status = 'queued', lease_until = 0 WHERE id = ?1")
      .bind(job.id).run();
    throw err;
  }
}
async function finish(env: Env, id: string, status: "done" | "failed", result: string) {
  await env.DB.prepare("UPDATE jobs SET status = ?1, result = ?2 WHERE id = ?3")
    .bind(status, result, id).run();
}
```

```jsonc
// wrangler.jsonc
"queues": {
  "producers": [{ "queue": "jobs", "binding": "JOBS" }],
  "consumers": [{ "queue": "jobs", "max_batch_size": 5, "max_retries": 5, "dead_letter_queue": "jobs-dlq" }]
}
```

The lease must outlast the slowest job. A claim narrows duplicates but can't undo an external call that succeeded just before a crash. The provider's idempotency key covers that gap. Add a consumer for `jobs-dlq` that marks the row `failed`.

### Fairness and what the user sees

One customer importing 50,000 rows must not block everyone else. Simplest first:

1. Cap queued and running jobs per tenant; refuse more with a clear message.
2. Separate queues for quick work (email) and heavy work (imports).
3. Per-tenant concurrency: a [key in Inngest](https://www.inngest.com/docs/guides/concurrency) or [Trigger.dev](https://trigger.dev/docs/queue-concurrency), or [`read_grouped_rr`](https://github.com/pgmq/pgmq/blob/main/docs/fifo-queues.md) in recent pgmq versions (check yours).

Also cap total concurrency to what the provider and database can take. In the UI show *queued, running, done, failed*, with a retry button. Poll every few seconds, then slower, and let people leave the page. Count AI cost when the job is accepted ([chapter 09](09-ai-features.md)).

## 4. Load testing

**Signal:** before a launch, a campaign, a big customer, or a change to the database or hosting.

### Ask the platform first

| Provider | Rule (checked 2026-12-29) |
|---|---|
| Vercel | Load testing is allowed [only on Enterprise, with prior authorisation](https://vercel.com/docs/production-checklist#load-testing). Unauthorised tests are listed under ["never fair use"](https://vercel.com/docs/limits/fair-use-guidelines#never-fair-use) |
| Supabase | The production checklist [tells you to load test, preferably on staging](https://supabase.com/docs/guides/deployment/going-into-prod). Team and Enterprise customers should give 2 weeks' notice of heavy tests |
| Cloudflare | We found no policy for ordinary load tests. Scans and penetration tests are allowed [on your own zones](https://developers.cloudflare.com/fundamentals/reference/scans-penetration/), and DDoS simulations against your own properties [need no permission](https://developers.cloudflare.com/ddos-protection/reference/simulate-ddos-attack/). Use a hostname on your own zone, and expect security rules to block you |

**On Vercel Hobby or Pro,** run the production build (`next build && next start`) in a container elsewhere, connected to a staging database of production size. That tests your code, queries and pool, which is where you will break. It doesn't test Vercel's scaling.

### Prepare

- **Staging only**, with realistic row counts and made-up data.
- **Mock whatever costs money or reaches people:** AI, email, SMS, payments. Make the mock slow (2 to 20 s) and let it return some 429s.
- **Create test sessions beforehand.** Supabase limits sign-ins and token refreshes to [150 per 5 minutes per IP](https://supabase.com/docs/guides/auth/rate-limits) by default, so logging in during the test measures the limiter.
- Set spending limits and estimate the bill. The script below makes about one request per user every 10 seconds: 1,000 users for 5 minutes is roughly 30,000 requests.

### A script

[k6](https://grafana.com/docs/k6/latest/) is free to run on your own machine. Simple tests need [about 1 to 5 MB of memory per virtual user](https://grafana.com/docs/k6/latest/testing-guides/running-large-tests/). Grafana's cloud version includes [500 virtual user hours a month, then $0.15 each](https://grafana.com/pricing/).

```js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';

const BASE = __ENV.BASE_URL;            // staging only
if (!BASE || !/staging|localhost/.test(BASE)) throw new Error('Refusing: not a staging URL');
const USERS = Number(__ENV.USERS || 10);
// [{ "token": "..." }] for test accounts, created before the run
const accounts = new SharedArray('accounts', () => JSON.parse(open('./accounts.json')));

export const options = {
  scenarios: {
    app: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: __ENV.RAMP || '1m', target: USERS },
        { duration: __ENV.HOLD || '5m', target: USERS },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '30s' }],
    'http_req_duration{name:list}': ['p(95)<500', 'p(99)<1500'],
    'http_req_duration{name:create}': ['p(95)<800', 'p(99)<2000'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const { token } = accounts[(__VU - 1) % accounts.length];
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const list = http.get(`${BASE}/api/projects`, { headers, tags: { name: 'list' } });
  check(list, { 'list is 200 JSON': (r) => r.status === 200 && Array.isArray(r.json()) });
  sleep(5 + Math.random() * 10);        // people read before they click

  const job = http.post(`${BASE}/api/jobs`, JSON.stringify({ kind: 'summary', key: `${Date.now()}-${__VU}-${__ITER}` }),
    { headers, tags: { name: 'create' } });
  check(job, { 'job accepted': (r) => r.status === 202 });
  sleep(5 + Math.random() * 10);
}
```

```sh
k6 run -e BASE_URL=https://staging.example.com -e USERS=10 load.js   # then 100, then 1000
```

| Stage | You learn | Continue if |
|---|---|---|
| 10 users | Your baseline | All checks pass |
| 100 | Missing indexes, N+1 queries, small pools | p95 within twice the baseline |
| 1,000 | The real limit, and how it fails | All thresholds pass, database CPU under 70%, queue drains |
| Push on until it breaks | Your headroom | It fails with quick 503s and recovers by itself |

- **p95** is the time 95% of requests beat; p99 shows the unlucky ones. Averages hide both. The thresholds here (p95 500 ms, p99 1.5 s, errors under 1%) are starting points, not a standard.
- Virtual users wait for each answer, so a slow server [quietly receives less load](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/). To test a fixed RPS, use the `ramping-arrival-rate` executor.
- During the run, watch database CPU, connections, slowest queries, queue age and 429s. Fix the first thing that breaks, then repeat the same run.

## 5. More capacity

### Database: bigger before more

1. **Fix queries** ([chapter 30](30-performance-and-caching.md)). Supabase advises not scaling until CPU stays [above 70% with queries already optimised](https://supabase.com/docs/guides/platform/read-replicas).
2. **Resize.** Small is about $15 a month, Medium $60, Large $110 (first dedicated CPU), XL $210. Expect [usually under 2 minutes of downtime](https://supabase.com/docs/guides/platform/compute-and-disk).
3. **Read replicas,** when about [80% of the work is reads](https://supabase.com/docs/guides/platform/read-replicas), or reports slow down users. They don't help writes, and they lag: someone who saves and reloads may see old data, so read your own writes, and permissions, from the primary. On Supabase they need a paid plan, physical backups and [Small compute or larger](https://supabase.com/docs/guides/platform/read-replicas/getting-started), cost [the same compute as the primary, and aren't covered by the Spend Cap](https://supabase.com/docs/guides/platform/manage-your-usage/read-replicas).
4. **Partitioning,** for tables that only grow, such as events and logs. The PostgreSQL rule of thumb is when a table [exceeds the server's memory](https://www.postgresql.org/docs/current/ddl-partitioning.html). It makes deleting old months cheap. It doesn't fix a missing index.
5. **Split by tenant.** D1 is [designed for many small databases](https://developers.cloudflare.com/d1/platform/limits/), each at most 10 GB. Elsewhere this comes last.

### App: make it stateless first

You can run two copies only if any copy can answer any request:

- Sessions in a signed cookie or the database ([chapter 04](04-sessions-and-login.md)), never in memory.
- Uploads in object storage, never on local disk.
- Rate limits, locks and counters in the database or Redis.
- Scheduled jobs run once, not once per copy.
- Finish open requests on `SIGTERM`, so deploys don't cut people off.

This applies on Vercel too: [concurrent requests can share an instance and its global variables](https://vercel.com/docs/functions). A user kept in a module variable can leak into someone else's response.

### Load balancers and containers

On Vercel and Workers the platform already balances and scales your code. Adding your own load balancer in front solves nothing.

**Signal for containers:** jobs beyond the platform's time limits, long-lived connections, native binaries, or steady traffic where functions cost more than a server.

| Platform | Scaling | Price |
|---|---|---|
| [Fly.io](https://fly.io/docs/launch/autostop-autostart/) | Built-in balancing with [soft and hard limits per machine](https://fly.io/docs/reference/load-balancing/). Starts and stops machines you created; never creates new ones | [1 GB shared from $6.70/month](https://fly.io/docs/about/pricing/) |
| [Railway](https://docs.railway.com/reference/scaling) | You set the replica count; traffic is spread randomly | [Hobby $5, Pro $20/month](https://docs.railway.com/reference/pricing/plans); $20 per vCPU and $10 per GB |
| [Render](https://render.com/docs/scaling) | Manual on all plans, autoscaling on CPU or memory from Pro | [Pro $25/month](https://render.com/pricing), plus $25 per 1 CPU, 2 GB instance |
| Google Cloud Run | Automatic, to zero. [80 requests per instance by default](https://docs.cloud.google.com/run/docs/about-concurrency) | [Per use, with a free tier](https://cloud.google.com/run/pricing) |
| AWS ECS on Fargate | Full control, most setup | About $36/month for 1 vCPU, 2 GB always on, from [per-second rates](https://aws.amazon.com/fargate/pricing/), plus a [load balancer at $0.0225/hour](https://aws.amazon.com/elasticloadbalancing/pricing/) and usage |

- **Run at least two copies** if downtime costs you money.
- **Health checks:** one light endpoint that says "send me traffic". Don't make a restart depend on the database, or one database blip restarts every copy at once.
- **Set a maximum.** Instances × pool size must stay under the database's connections. It also caps cost.

### Kubernetes

Kubernetes schedules many containers over many machines. It is worth it when at least two of these hold: several services that scale differently; someone who can own it, on call included; customers who need it inside their own cloud; software that ships as Kubernetes operators; hosted platforms that cost more than running it.

| | Fixed cost |
|---|---|
| AWS EKS | [$0.10/hour, about $73/month per cluster](https://aws.amazon.com/eks/pricing/). On an old version, $0.60/hour, about $438 |
| Google GKE | [$0.10/hour, with a $74.40 monthly credit](https://cloud.google.com/kubernetes-engine/pricing) that covers one zonal or Autopilot cluster |
| DigitalOcean | [Control plane free, high availability $40, nodes from $12, load balancer from $12](https://www.digitalocean.com/pricing/kubernetes). Three small nodes with both: $88/month |

The larger cost is time. Each version gets [about one year of patches](https://kubernetes.io/releases/), so upgrades never end, and [logging, monitoring and deployment are yours to add](https://kubernetes.io/docs/concepts/overview/). Use a managed cluster and keep the database outside it.

## 6. When it is too much anyway

**Load shedding** means refusing some requests quickly so the rest succeed. An overloaded server that accepts everything [ends up answering after clients have given up](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/).

- Answer `503` with [`Retry-After`](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3), early, before touching the database.
- Set timeouts on every query and outbound call, shorter than the function's limit ([chapter 32](32-reliability-and-spending-limits.md)).
- Decide the order now. Shed first: exports, analytics, recommendations, AI extras. Then new sign-ups. Keep last: login, payments, saving work.
- Give each a [switch you can flip without a deploy](32-reliability-and-spending-limits.md#feature-flags-and-kill-switches).
- Serve something simpler: a cached list or a waitlist form. Cloudflare's [Waiting Room](https://developers.cloudflare.com/waiting-room/plans/) needs the Business plan.
- Never shed security. If a permission check or spending cap can't run, refuse.

## 7. The ladder

Prices are list prices checked 2026-12-29, before usage and tax, for one small app.

| Stage | Signal to move here | Add | Rough monthly cost |
|---|---|---|---|
| 0. Prototype | Starting | Free plans | $0 |
| 1. Launch | Real users or payments | Paid plans, own SMTP, spending limits, indexes | $5 (Workers) or $45 (Vercel + Supabase) |
| 2. Queue | Requests over 2 s, provider 429s, lost emails | One queue, one worker, a DLQ | +$0 to $20 |
| 3. Cache | Same costly read repeated, already indexed | CDN rules, then Redis ([chapter 30](30-performance-and-caching.md)) | +$0 to $20 |
| 4. Bigger database | CPU above 70% sustained, queries optimised | Medium, then Large compute | $95 or $145 (Vercel + Supabase) |
| 5. Containers | Time limits, sockets, steady heavy work | 2 instances, health checks, a maximum | +$15 to $100 |
| 6. Read replicas | About 80% reads, or reports hurting users | One replica at the primary's size | +$110 or more (Large) |
| 7. Partition or split | A table larger than memory, or one tenant dominating | Partitions, a database per tenant | Mostly your time |
| 8. Kubernetes | Two or more of the reasons above | Managed cluster, an owner | $90 to $500+, plus a person's time |

You can skip stages, but adding servers (5) in front of a full database (4) only moves the queue.

## 8. Launch day

**Two weeks before:** run the load test and fix the first bottleneck. Set up your own SMTP and raise the auth email limit. Ask AI, email and SMS providers for higher limits in writing. Test a restore ([chapter 11](11-backups.md)).

**The day before:** resize the database now, since resizing means downtime. Freeze risky changes. Try each switch. Raise spending limits to what you can afford, but keep them. Write down the rollback step.

**On the day:** if you can, invite in waves (10%, 50%, everyone). Keep one screen open with errors, p95, database CPU, connections, oldest queued job, DLQ and spend. If something slows, flip a switch first and investigate second. No new code unless the site is down. Follow the [incident plan](13-monitoring-and-incidents.md) if data may be involved.

**The day after:** scale back down, empty the DLQ, and write down the peak RPS and what bent first.

## Common mistakes

- Reading "1,000 users" as 1,000 requests per second.
- Adding web servers when the database is full.
- A worker that trusts the tenant ID in the message.
- Retrying at once, forever, in every layer.
- Testing one cached page with one account and calling it 1,000 users.

## Checklist

- [ ] Peak RPS and in-flight work estimated from your own numbers
- [ ] Slow and external work runs in a queue; the request returns a job ID
- [ ] Jobs idempotent: unique key in the database, job ID sent to the provider
- [ ] Visibility timeout or lease longer than the slowest job
- [ ] Backoff with jitter, a retry limit, a dead-letter path with an alert
- [ ] Worker loads the tenant from the database and checks membership again
- [ ] Jobs capped per tenant; status and retry visible to the user
- [ ] Load test at 10, 100 and 1,000 users on staging, with paid APIs mocked and provider rules followed
- [ ] No sessions, files or counters in process memory or on local disk
- [ ] Maximum instances × pool size below the database's connection limit
- [ ] Off switches for expensive features, tried before launch
- [ ] Own SMTP in place and auth email limits raised before launch

## Sources

Checked 2026-12-29.

- Incidents: [Square, March 2017](https://developer.squareup.com/blog/incident-summary-2017-03-16)
- Vercel: [function limits](https://vercel.com/docs/functions/limitations), [load testing](https://vercel.com/docs/production-checklist/load-testing), [fair use](https://vercel.com/docs/limits/fair-use-guidelines), [Queues](https://vercel.com/docs/queues/concepts), [Workflows](https://vercel.com/docs/workflows)
- Supabase: [compute](https://supabase.com/docs/guides/platform/compute-and-disk), [Queues](https://supabase.com/docs/guides/queues), [read replicas](https://supabase.com/docs/guides/platform/read-replicas), [production checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
- Cloudflare: [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Queues](https://developers.cloudflare.com/queues/configuration/batching-retries/), [D1](https://developers.cloudflare.com/d1/platform/limits/)
- Practice: [AWS on retries](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/), [AWS on load shedding](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/), [Google SRE on cascading failures](https://sre.google/sre-book/addressing-cascading-failures/), [k6 test types](https://grafana.com/docs/k6/latest/testing-guides/test-types/), [pgmq](https://github.com/pgmq/pgmq)

---

[← Performance and caching](30-performance-and-caching.md) · [Contents](../README.md#contents) · [Reliability and spending limits →](32-reliability-and-spending-limits.md)
