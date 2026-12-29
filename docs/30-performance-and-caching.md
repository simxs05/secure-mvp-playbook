# 30 · Performance: database, caching and the front end

Most slow MVPs have one missing index, one query inside a loop, or one huge image. Find it first. A cache added too early hides the problem and adds a new one: private data in a shared place.

Order of work: **measure, fix the query, fix the page, then cache.** The SQL and code below are illustrative and not covered by this repo's tests.

## What goes wrong

- **A cache serves one user's page to another.** On 25 December 2015 a caching rule deployed during an attack stored pages of signed-in Steam users. Requests from about 34,000 users, some containing billing addresses and purchase history, may have been shown to others ([Valve](https://store.steampowered.com/news/19852/)).
- **The platform turns caching on for you.** On 30 March 2026 a Railway change cached GET responses for 52 minutes on about 0.05% of its domains that had the CDN off. Signed-in responses could reach other people. Origin `Cache-Control` headers were respected; most GET responses without them were cached ([Railway](https://blog.railway.com/p/incident-report-march-30-2026-accidental-cdn-caching)). An explicit `no-store` was the difference.
- **The cache client mixes up answers.** In March 2023 a redis-py bug showed some ChatGPT users another user's chat titles, and may have exposed payment details of 1.2% of active Plus subscribers. One of the fixes was checking that cached data belongs to the requesting user ([OpenAI](https://openai.com/index/march-20-chatgpt-outage/)).
- **An attacker makes the cache store a private page.** A researcher found that ChatGPT's CDN cached everything under `/share/`, and that an encoded `../` in that path reached the session endpoint. A victim's click put their token in the shared cache ([write-up, 2024](https://nokline.github.io/bugbounty/2024/02/04/ChatGPT-ATO.html)).
- **The list page dies at 100,000 rows.** Scanning 200 test rows was fast.

## Decision table

| Symptom | Likely cause | First fix | When you need Redis (or KV, or a remote cache) |
|---|---|---|---|
| One list or dashboard is slow, and gets slower every month | Full scan or sort | Composite index | Not for this |
| A page runs dozens of similar queries | N+1 | One join, or one `IN` query | Not for this |
| Page 1 is fast, page 500 is slow | `OFFSET` | Keyset pagination | Not for this |
| Fast as admin, slow as a normal user | RLS policy runs per row | Index the policy columns, wrap `auth.uid()` in a `select` | Not for this |
| "Too many connections" under load | One pool per serverless instance | Transaction pooler, small pools | Not for this |
| D1 "overloaded", or rows read far above rows returned | Scans, or many small queries in a row | Index, then `batch()` | After that, for hot reads that tolerate staleness |
| Public pages are slow or expensive | Rendered on every request | CDN cache or prerendering | Not for this |
| The same costly result is recomputed by many instances | No shared cache | Precompute it in a table on a schedule | When the query is indexed, still slow or frequent, and the platform cache isn't enough |
| You need shared counters, locks or rate limits across instances | Memory is per instance | Database counter ([chapter 15](15-supabase.md), section 7) | When those writes become a visible share of database load |
| Server is fast, page still feels slow | Images, JavaScript, third-party scripts | Core Web Vitals work below | Never |

## 1. Find the slow thing

**Postgres.** [`pg_stat_statements`](https://supabase.com/docs/guides/database/extensions/pg_stat_statements) groups identical queries. Sort by total time, not by the slowest single run: a 5 ms query called a million times costs more than a 2 s monthly report.

```sql
select calls,
       round(mean_exec_time::numeric, 1) as mean_ms,
       round(total_exec_time::numeric)   as total_ms,
       rows, query
from pg_stat_statements
order by total_exec_time desc
limit 20;
```

Then explain the query **as the role that runs it**, or you will miss the cost of RLS. `EXPLAIN ANALYZE` really [executes the statement](https://www.postgresql.org/docs/current/sql-explain.html), so wrap it in a transaction and roll back.

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"<test user uuid>"}';
explain (analyze, buffers)
select id, name, created_at from uploads
where user_id = '<test user uuid>'
order by created_at desc, id desc limit 10;
rollback;
```

Look for `Seq Scan` on a big table, a large `Rows Removed by Filter`, a `Sort` before a small `Limit`, and estimated rows far from actual rows. Test with production-like row counts of synthetic data; a scan of a tiny table is fine.

**Supabase.** The [Performance Advisor](https://supabase.com/docs/guides/database/database-advisors) flags unindexed foreign keys and unused indexes. The [index advisor](https://supabase.com/docs/guides/database/extensions/index_advisor) suggests indexes for one query, and [`supabase inspect db outliers`](https://supabase.com/docs/guides/database/inspect) works from the terminal. Confirm suggestions with `EXPLAIN`.

**D1.** Every result has [`meta.rows_read`](https://developers.cloudflare.com/d1/platform/pricing/). Compare it with the rows returned; the ideal ratio is close to 1. [`wrangler d1 insights`](https://developers.cloudflare.com/d1/observability/metrics-analytics/) lists the worst queries (Cloudflare labels that command experimental):

```sh
npx wrangler d1 insights <database_name> --sort-type=sum --sort-by=reads --limit=10
```

Bound parameters are not stored in those metrics, so `.bind()` also keeps personal data out. The dashboard's [index recommendations](https://developers.cloudflare.com/d1/observability/metrics-analytics/index-recommendations/) send your queries and schema to Workers AI (you can turn that off) and need testing. Check a fix with `EXPLAIN QUERY PLAN`: you want `SEARCH ... USING INDEX`, not `SCAN`.

## 2. Indexes

**Order the columns like the question.** Equality columns first, then the sort. For "this user's 10 latest uploads":

```sql
-- Works in Postgres and D1. In Postgres production, add CONCURRENTLY (below).
create index uploads_user_recent
  on uploads (user_id, created_at desc, id desc);
```

The database jumps to one user and reads 10 entries already in order. `id` breaks ties, which pagination needs. An index with `created_at` first is much less useful here, because a B-tree is [most efficient with conditions on its leading columns](https://www.postgresql.org/docs/current/indexes-multicolumn.html). An index can be read backwards, so `desc` is only essential for [mixed directions](https://www.postgresql.org/docs/current/indexes-ordering.html).

**Index foreign keys.** Postgres indexes primary keys and unique constraints for you, [not the referencing column](https://www.postgresql.org/docs/current/ddl-constraints.html). Without it, deleting a parent row scans the child table.

**Index the columns in RLS policies.** In [Supabase's test](https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv) on 100,000 rows, an index on the policy column took a query from 171 ms to under 0.1 ms, and wrapping `auth.uid()` in a `select` took another from 179 ms to 9 ms. Repeat the filter in the query (`.eq('user_id', id)`) to help the planner. The policy stays the security control ([chapter 21](21-advanced-platforms.md)).

**Create indexes without blocking writes.** A normal `CREATE INDEX` blocks inserts, updates and deletes until it finishes. On a live Postgres table:

```sql
create index concurrently if not exists uploads_user_recent
  on uploads (user_id, created_at desc, id desc);
```

It takes longer and [cannot run inside a transaction block](https://www.postgresql.org/docs/current/sql-createindex.html), so give it its own migration and check how your tool wraps migrations. If it fails it leaves an `INVALID` index that slows writes and helps nobody, and `if not exists` will then skip over it. Find those, drop them and retry:

```sql
select indexrelid::regclass from pg_index where not indisvalid;
```

**Every index has a cost.** Each write must update it and it takes disk. On D1 a write that includes an indexed column counts as [an additional row written](https://developers.cloudflare.com/d1/platform/pricing/). Before dropping an "unused" one, check that no monthly job needs it.

## 3. Ask for less

**N+1.** One query for 50 projects, then 50 queries for their owners. Each is fast; the clue is a high `calls` number. Supabase follows [foreign keys in a nested select](https://supabase.com/docs/guides/database/joins-and-nesting):

```ts
const { data, error } = await supabase
  .from('projects')
  .select('id, name, owner:profiles(id, display_name)')
  .eq('org_id', orgId)
  .order('created_at', { ascending: false })
  .limit(50)
```

With an ORM, use its relation loading or one `IN (...)` query. In D1, [`batch()`](https://developers.cloudflare.com/d1/platform/limits/) sends several statements in one request. D1 allows 100 bound parameters per query, so chunk long `IN` lists.

**Name the columns.** `select *` drags along large JSON and text, and leaks the private column someone adds next month. Always set a server-side maximum on `limit`.

**Keyset pagination.** Rows skipped by `OFFSET` are [still computed](https://www.postgresql.org/docs/current/queries-limit.html), and new rows shift the pages. Ask for "after the last one I saw" instead:

```sql
select id, name, created_at::text as created_at
from uploads
where user_id = $1
  and (created_at, id) < ($2::timestamptz, $3)
order by created_at desc, id desc
limit 20;
```

Keep `created_at` as text in the cursor. A JavaScript `Date` holds milliseconds and Postgres holds microseconds, so a round trip through `Date` can skip or repeat rows. Treat the cursor as untrusted input: validate it, and take `user_id` from the session, never from the cursor. You lose "jump to page 37"; `OFFSET` is fine for small admin tables.

## 4. Connections from serverless

Postgres connections are scarce. A Supabase Micro instance allows [60 database connections and 200 pooler clients](https://supabase.com/docs/guides/platform/compute-and-disk), and Supabase's own services use some of the 60. Ten serverless instances with a pool of 10 would want 100.

| You run | Use on Supabase | Notes |
|---|---|---|
| Browser, or `supabase-js` | Data API over HTTPS | No connection string to manage |
| Vercel Functions with an ORM or `pg` | Shared pooler, **transaction mode**, port 6543 | [No prepared statements](https://supabase.com/docs/guides/database/connecting-to-postgres) and no session state |
| Long-running server | Direct connection, or **session mode** (5432) if you only have IPv4 | Direct is IPv6 unless you buy the add-on |
| Heavy load on a paid plan | Dedicated pooler | Transaction mode, and it does support prepared statements |
| Migrations, `pg_dump` | Direct connection | |

- **Prepared statements** cause the classic "prepared statement does not exist" errors. [Turn them off](https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL): `prepare: false` in postgres.js, `?pgbouncer=true` in Prisma. Queries stay parameterised.
- **Session state can cross users.** In transaction mode the next transaction may get a different connection. Set a tenant or role only with `set local` or `set_config(..., true)` inside the same transaction as the query.
- **Vercel Fluid compute**, on by default for new projects [since 23 April 2025](https://vercel.com/docs/fluid-compute), lets several requests share one instance. Create the pool once outside the handler, call [`attachDatabasePool(pool)`](https://vercel.com/kb/guide/connection-pooling-with-functions) so idle connections close before the instance is suspended, and always release clients in `finally`. Start small (for example 3 to 5) and test. Sharing also means **module-level variables are shared between users**: never keep the current user in one.
- **Put functions next to the database.** New Vercel projects default to [Washington, D.C.](https://vercel.com/docs/functions/configuring-functions/region). With a database in Frankfurt, every query crosses the Atlantic.
- **Raise the pool size last.** If heavy use goes through the Data API, Supabase advises care [above 40% of maximum connections](https://supabase.com/docs/guides/database/connection-management).

## 5. D1: limits and the bill

- One D1 database [processes queries one at a time](https://developers.cloudflare.com/d1/platform/limits/). At 1 ms each that is at most 1,000 per second; at 100 ms, 10 per second. One bad query slows everybody.
- A database is capped at 10 GB (500 MB on Free) and this can't be raised. Plan a split by tenant early.
- You pay for [rows read, not rows returned](https://developers.cloudflare.com/d1/platform/pricing/). The free plan allows 5 million a day: only 500 scans of a 10,000-row table, after which queries fail until 00:00 UTC. The paid plan includes 25 billion a month, then $0.001 per million.
- After adding an index, run [`PRAGMA optimize`](https://developers.cloudflare.com/d1/best-practices/use-indexes/).

## 6. Caching, one layer at a time

First answer: who may see this, how old may it be, and what event makes it wrong? If you can't answer the first, don't cache it.

| Layer | Good for | Watch out |
|---|---|---|
| 1. Browser and CDN (`Cache-Control`) | Hashed assets, public pages, public API responses | Shared between all visitors |
| 2. Framework cache (Next.js) | Prerendered pages, public data in a page | Authorisation must happen outside it |
| 3. Workers Cache or Cache API | Public responses from a Worker | Different keys and scope, see below |
| 4. KV | Config, flags, read-heavy values | Changes can take [60 seconds or more](https://developers.cloudflare.com/kv/concepts/how-kv-works/) to appear; one write per second per key |
| 5. Redis (for example Upstash) | Computed results shared by instances, counters, locks | One more service, secret, bill and processor |

### HTTP and CDN

| Response | Header |
|---|---|
| Signed-in, personal or per-tenant | `private, no-store` |
| File with a hash in its name | `public, max-age=31536000, immutable` |
| Public page or API, a minute old is fine | `public, max-age=0, s-maxage=60, stale-while-revalidate=300` |

`s-maxage` is for shared caches. `no-cache` does **not** mean "don't store"; it means "check before reuse". Cloudflare's CDN [doesn't cache HTML or JSON by default](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/) and decides by file extension. A "cache everything" rule removes that protection.

### Next.js 16 as it works today

Many tutorials are outdated. Two models exist:

- **Without Cache Components:** `fetch` is [not cached by default](https://nextjs.org/docs/app/guides/caching-without-cache-components). You opt in with `cache: 'force-cache'`, `next.revalidate` or `unstable_cache`.
- **With `cacheComponents: true`** (now on in [apps made with the recommended `create-next-app` defaults](https://nextjs.org/docs/app/getting-started/caching)): you mark work with `'use cache'`, and request-time data streams inside `<Suspense>`.

Three directives, three places:

| Directive | Stored where |
|---|---|
| [`'use cache'`](https://nextjs.org/docs/app/api-reference/directives/use-cache) | Prerendered output, plus memory of one instance at runtime. On serverless it typically doesn't survive between requests |
| [`'use cache: remote'`](https://nextjs.org/docs/app/api-reference/directives/use-cache-remote) | A shared cache provided by the host, or your own handler |
| [`'use cache: private'`](https://nextjs.org/docs/app/api-reference/directives/use-cache-private) | Not stored on the server across requests in production; browser memory only |

```ts
// lib/stats.ts. Call only after the server has verified membership of orgId.
import { cacheLife, cacheTag } from 'next/cache'

export async function getOrgStats(orgId: string) {
  'use cache: remote'
  cacheLife('minutes')
  cacheTag(`org:${orgId}:stats`)
  return loadOrgStats(orgId) // its SQL must filter by orgId
}
```

- Arguments and captured variables are part of the key. Pass a verified `orgId` or `userId`, not the session token.
- **The trap:** cached functions can't read cookies, so people switch to the `service_role` client inside them. That bypasses RLS. Check access before the call and filter by tenant inside it.
- After a change, call [`updateTag(tag)`](https://nextjs.org/docs/app/getting-started/revalidating) in a Server Action when the user must see their own edit at once, or `revalidateTag(tag, 'max')` when briefly stale is fine.
- **Patch.** Next.js 16.0.0 to 16.4.4 could give different binary arguments (`Blob`, `Uint8Array`) the same `use cache` key and share results between users ([advisory, November 2026](https://github.com/vercel/next.js/security/advisories/GHSA-rhh4-g77r-r9qj), fixed in 16.4.5).

### Cloudflare Workers

- **[Workers Cache](https://developers.cloudflare.com/workers/cache/)** (`"cache": { "enabled": true }`) answers before your Worker runs, is tiered, and merges simultaneous misses into one run.
- **[Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)** (`caches.default`) is called from your code, stays in one data centre and doesn't merge misses. It ignores `stale-while-revalidate`.

Before you enable Workers Cache, know [what is not in its key](https://developers.cloudflare.com/workers/cache/cache-keys/): **the host, `Cookie` and `Authorization`**. Requests with `Authorization` are normally bypassed, but one with only a session cookie is not. `tenant-a.example.com/home` and `tenant-b.example.com/home` share an entry. So send `no-store` on every private response, and put the tenant in `ctx.props` or the path.

[Hyperdrive](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/) caches read queries for 60 seconds **by default** and doesn't clear them when you write. Cloudflare recommends a cache-disabled configuration for sessions, permissions and billing. Use one for queries that depend on RLS session settings too: the docs don't say those settings are part of the key.

### Redis, when the table above says so

Upstash has a [free tier](https://upstash.com/pricing/redis) of 250 MB and 500,000 commands a month, then $0.20 per 100,000 commands with a monthly budget cap you can set. At its size limit it [rejects writes unless you enable eviction](https://upstash.com/docs/redis/features/eviction).

A **stampede** is a popular key expiring while hundreds of requests all rebuild it. [`shared-cache.ts`](../examples/worker/src/shared-cache.ts) handles it ([tests](../examples/worker/test/operations.test.ts)):

- One request takes a lock and rebuilds. The lock holds a random token, so a slow request can't delete a lock that now belongs to someone else.
- The others get the old value for a while. With no old value they wait, then get `CacheBusy`: answer `503` with `Retry-After`. They never all run the query themselves.
- TTLs are spread by 10% either way, so keys don't expire together.

The helper works with any store. This is the adapter for Upstash (illustrative, not run in this repo's tests):

```ts
import { Redis } from '@upstash/redis'
import type { CacheStore } from './shared-cache'
const redis = Redis.fromEnv()

export const store: CacheStore = {
  get: (key) => redis.get(key),
  set: (key, value, ttlMs) => redis.set(key, value, { px: ttlMs }),
  lock: async (key, token, ttlMs) =>
    (await redis.set(key, token, { nx: true, px: ttlMs })) === 'OK',
  unlock: (key, token) => redis.eval( // compare and delete in one step
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0",
    [key], [token]),
}

const stats = await cached(store, tenant, 'stats',
  { ttlMs: 60_000, staleMs: 300_000, maxLoadMs: 10_000 }, () => loadStats(tenant))
```

**This lock saves work; it doesn't guarantee a single run.** If a load takes longer than `maxLoadMs`, the lock expires and a second request may start. Set the database statement timeout below it. Never use this lock to protect a payment or a write: use a database constraint for that.

`tenant` comes from the verified session. If results differ by role or user, put that in `name`. Values must survive JSON. If Redis is down every request hits the database, so load-test that. [Probabilistic early refresh](https://www.vldb.org/pvldb/vol8/p886-vattani.pdf) is a lock-free alternative.

**Invalidation.** Always set a TTL, because one day a clearing event gets lost. Commit the database write first, then delete the key. A slow reader can still put the old value back after your delete; the TTL limits the damage. Bump `v1` when the shape changes. Never decide permissions, balances or revoked sessions from a stale cache.

## 7. Keep private data out of shared caches

1. **`no-store` by default** on everything behind login, including errors and redirects. Opt public routes in, one by one ([chapter 05](05-csrf-and-headers.md)).
2. **Tenant in every key,** from the session. Add user, role and language if the output depends on them.
3. **Don't rely on `Vary: Cookie`.** Vercel [refuses to cache](https://vercel.com/docs/caching/cdn-cache) such responses. Use `private` or `no-store`.
4. **Stop web cache deception.** It works when `/account/x.css` returns the account page and the CDN sees a stylesheet ([PortSwigger](https://portswigger.net/web-security/web-cache-deception)). Return 404 for unknown paths, avoid broad prefix rules, and turn on Cloudflare's [Cache Deception Armor](https://developers.cloudflare.com/cache/cache-security/cache-deception-armor/) in the cache rule. It checks that the extension matches the content type, but an origin `Cache-Control` header or an Edge TTL rule can override it.
5. **Test it on staging.** Request a private page as user A, then the same URL as user B and signed out. Repeat with `/x.css` added. Check the body, and `cf-cache-status` or `x-vercel-cache`: a private URL must never say `HIT`.
6. **Deletion includes caches.** Cached personal data is still personal data. Keep TTLs short and purge by tag or key on account deletion ([chapter 10](10-privacy-and-gdpr.md)).

If it happens anyway: disable the rule, purge everything, keep the logs, and treat it as a personal data breach ([chapter 13](13-monitoring-and-incidents.md)).

## 8. The front end

Google's [Core Web Vitals](https://web.dev/articles/vitals), judged at the 75th percentile of real visits, mobile and desktop separately:

| Metric | Good | Usual culprit |
|---|---|---|
| LCP (main content appears) | 2.5 s or less | Slow server response, huge or late hero image |
| INP (reaction to input) | 200 ms or less | Too much JavaScript |
| CLS (layout jumps) | 0.1 or less | Images, embeds and banners without reserved space |

INP replaced FID in 2024; ignore advice about FID.

- **Images.** Serve the displayed size in WebP or AVIF, with width and height set. [Never lazy-load the LCP image](https://web.dev/articles/optimize-lcp). In Next.js 16 the `priority` prop is [deprecated](https://nextjs.org/docs/app/api-reference/components/image): for a hero, use `loading="eager"` with `fetchPriority="high"`. Set `sizes` on responsive images, or the browser assumes full width.
- **JavaScript.** Keep `'use client'` on small leaf components. Load charts, editors and maps only when opened. From 16.1, [`npx next analyze`](https://nextjs.org/docs/app/guides/package-bundling) shows what is in the bundle.
- **Third-party scripts.** Each costs speed, trust and privacy. Remove what nobody uses, load the rest with [`async` or `defer`](https://web.dev/articles/efficiently-load-third-party-javascript), and show a static preview for chat and video until the click. Self-host fonts.
- **Lab and field differ.** Lighthouse is one simulated visit and can't measure INP. Use it to catch regressions, and [Chrome field data in PageSpeed Insights](https://web.dev/articles/optimize-lcp) or your own to judge.

### Measure real users without tracking them

The [`web-vitals`](https://github.com/GoogleChrome/web-vitals) library is about 3 KB. Send the minimum to your own endpoint:

```ts
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals'

export function reportVitals(route: string) { // the pattern, '/invoices/[id]', never the URL
  const send = (m: Metric) => navigator.sendBeacon('/api/vitals',
    JSON.stringify({ name: m.name, value: Math.round(m.value * 1000) / 1000, route }))
  onCLS(send); onINP(send); onLCP(send)
}
```

Call it once per page load. No user ID, query string, full user agent or stored IP. On the server, accept only known names and routes, cap the body size, rate-limit it, and keep daily aggregates.

Vercel Speed Insights sets no lasting ID (its hash [changes daily](https://vercel.com/docs/speed-insights/privacy-policy)), but it does collect the page URL. Redact IDs and tokens with `beforeSend`.

**"No cookies, so no consent" is not a safe rule in the EU.** The EDPB's [Guidelines 2/2023](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-22023-technical-scope-art-53-eprivacy-directive_en) (paragraphs 33 and 53) read ePrivacy Article 5(3) as covering JavaScript that makes the browser send information back, even when it was produced locally. Whether an exemption covers simple performance measurement depends on the country, so check your regulator's guidance. The EU is also negotiating changes to these cookie rules ([Council note, June 2026](https://data.consilium.europa.eu/doc/document/ST-9773-2026-REV-1/en/pdf)), so recheck. Not legal advice.

## Common mistakes

- Adding Redis to hide a missing index.
- Testing speed with 50 rows, as an admin who bypasses RLS.
- A cache key built from an ID in the URL that nobody authorised.
- Caching errors or empty results for an hour.

## Checklist

- [ ] Top 20 queries by total time reviewed; the worst explained as the real role, with realistic row counts
- [ ] Composite indexes match the main lists; foreign keys and RLS columns indexed; live builds `CONCURRENTLY`, none left invalid
- [ ] No N+1 on main pages; columns named; every list has a maximum; keyset pagination on growing lists
- [ ] Serverless uses the transaction pooler with small pools, in the database's region
- [ ] D1 `rows_read` is close to rows returned on hot queries
- [ ] Private responses send `private, no-store`; public caching is opt-in per route
- [ ] Every shared cache key contains the verified tenant, and every entry has a TTL
- [ ] Two-user and signed-out cache test passes, including the `/x.css` variant
- [ ] App still works with the cache switched off
- [ ] LCP, INP and CLS are good at the 75th percentile on mobile, measured without identifiers

## Sources

Checked 2026-12-29. Every number and limit links to its source where it appears. Also used:

- [Supabase: connection pooling and limits](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits)
- [Cloudflare KV limits](https://developers.cloudflare.com/kv/platform/limits/)
- [Vercel: Cache-Control headers](https://vercel.com/docs/caching/cache-control-headers)
- [RFC 9111, HTTP caching](https://www.rfc-editor.org/rfc/rfc9111) and [RFC 5861, stale-while-revalidate](https://www.rfc-editor.org/rfc/rfc5861)

---

[← Legal contracts for builders](29-legal-contracts-for-builders.md) · [Contents](../README.md#contents) · [Scaling and load testing →](31-scaling-and-load-testing.md)
