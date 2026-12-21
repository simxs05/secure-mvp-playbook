# 21 · Advanced Supabase, Vercel and Cloudflare: high leverage, low effort

Chapters [15](15-supabase.md), [16](16-vercel.md) and the Worker examples cover the baseline. This chapter collects the features that most MVPs never turn on, even though each one takes an AI coding agent minutes to wire up and closes a real class of incident. They are ordered by return on effort.

> Platform features and plan limits change quickly. Check each item against the current Supabase, Vercel and Cloudflare docs before relying on it ([AGENTS.md](../AGENTS.md)).

## Supabase

### 1. Put roles and tenant in the JWT with a Custom Access Token Hook
**What:** a Postgres function that runs every time Supabase issues a token and adds claims such as `tenant_id` and `role`.
**Why:** RLS policies read `auth.jwt()` instead of joining a memberships table on every row. Policies get simpler (fewer bugs) and faster (lower DB cost).
```sql
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb language plpgsql stable as $$
declare claims jsonb := event->'claims'; m record;
begin
  select tenant_id, role into m from public.memberships
   where user_id = (event->>'user_id')::uuid limit 1;
  claims := jsonb_set(claims, '{app}', jsonb_build_object('tenant_id', m.tenant_id, 'role', m.role));
  return jsonb_set(event, '{claims}', claims);
end $$;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
grant select on public.memberships to supabase_auth_admin;
```
Policy: `using (tenant_id = ((select auth.jwt()) -> 'app' ->> 'tenant_id')::uuid)`.
**Watch:** claims are a snapshot until the token refreshes. Keep access tokens short and re-check sensitive actions (removing a member, billing) against the table, not the claim. Supabase recommends not making the hook `security definer`.

### 2. Require MFA in the database, not only in the UI
**What:** a restrictive RLS policy that only lets users with `aal = 'aal2'` (they completed a second factor) touch sensitive tables.
```sql
create policy "admin data needs mfa" on public.billing as restrictive
  for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2');
```
**Why:** a stolen password or a phished session without the second factor can't read billing or admin data, even through the raw API.
**Watch:** a 2026 disclosure described a way to turn a pre-MFA refresh token into an AAL2 token in Supabase Auth. Confirm it is patched on your project's Auth version, keep refresh-token rotation on, and revoke sessions on suspicion.

### 3. Wrap `auth.uid()` and `auth.jwt()` in a subselect inside policies
`using (user_id = (select auth.uid()))` instead of `using (user_id = auth.uid())`. Postgres evaluates the subselect once per query instead of once per row. Same security, often an order of magnitude faster on big tables. Pair it with an index on every column a policy filters by.

### 4. Turn on the Auth protections that are one toggle each
- **Leaked password protection** (checks new passwords against Have I Been Pwned; paid plans).
- **CAPTCHA** (Turnstile or hCaptcha) on sign-up, sign-in and password reset.
- **Email confirmation**, short OTP and magic-link expiry, **refresh token rotation** with a short reuse interval.
- **Session limits** (time-box, inactivity timeout, single session per user) where your plan offers them.
- Disable sign-up methods you don't use (anonymous sign-ins, phone, unused OAuth providers). Every enabled method is attack surface.

### 5. Shrink the exposed API
- In the Data API settings, expose only the schemas the client needs. Keep everything else in a private schema reached through server code or `security definer` functions with `set search_path = ''`.
- Disable GraphQL (`pg_graphql`) if you don't use it.
- Move extensions out of `public` into an `extensions` schema.
- Use **network restrictions** so only your server IPs reach Postgres directly, and enforce SSL.

### 6. Secrets in Vault, not in tables or client code
Store third-party API keys used by database functions or Edge Functions in **Supabase Vault** (encrypted at rest, readable only by roles you grant). For keys used only by Edge Functions, use function secrets. Never in `NEXT_PUBLIC_*`, never in a plain table.

### 7. Make the Security Advisor a CI gate
The Security and Performance Advisors are backed by an open-source linter (splinter). Run it against your local or branch database in CI and fail the build on new `ERROR` findings: RLS disabled on a public table, mutable `search_path` on a definer function, an exposed `auth.users` view. It catches the classic mistakes before they ship. Configure rules you deliberately accept instead of ignoring the whole report.

### 8. Storage: private buckets, RLS on objects, short signed URLs
Default every bucket to private. Write RLS on `storage.objects` using the path (e.g. `(storage.foldername(name))[1] = (select auth.uid())::text`), set allowed MIME types and size limits on the bucket, and serve files through signed URLs that expire in minutes.

### 9. Backups you can actually restore
Turn on **point-in-time recovery** for production, and once per quarter restore a backup into a branch or a scratch project and run your test suite against it. An untested backup is a hope, not a backup ([chapter 11](11-backups.md)).

## Vercel

### 10. Rate limit per user in code with `@vercel/firewall`
```ts
import { checkRateLimit } from "@vercel/firewall";
export async function POST(req: Request) {
  const userId = await getUserId(req);                 // your auth
  const { rateLimited } = await checkRateLimit("api-ai-generate", { request: req, rateLimitKey: userId });
  if (rateLimited) return new Response("Too many requests", { status: 429 });
  // ... expensive work
}
```
The rule (`api-ai-generate`) is defined in the Firewall dashboard. The key defaults to the client IP; keying by user stops one account from burning your AI budget from many IPs. **ROI:** the cheapest cost cap you can add to an AI feature ([chapter 2](02-scope-and-stack.md)).

### 11. Block bots on the endpoints that cost money with BotID
BotID (powered by Kasada) adds an invisible challenge to the browser and lets the server check the result: `const { isBot } = await checkBotId(); if (isBot) return 403`. Put it on sign-up, checkout, contact forms and AI endpoints. It stops scripted abuse that IP rate limits miss, with no CAPTCHA for real users.

### 12. WAF custom rules and Attack Challenge Mode
Write a few rules once: block paths you never serve (`/wp-admin`, `/.env`, `/.git`), challenge traffic from countries you don't sell to on sign-up routes, and rate limit `/api/*` by IP. Keep **Attack Challenge Mode** in your incident runbook: one switch that puts every visitor through a challenge during an attack ([chapter 13](13-monitoring-and-incidents.md)).

### 13. Mark every secret as Sensitive
Sensitive environment variables can't be read back from the dashboard or API after they're saved, only used by deployments. Make it the default for every secret. A third-party write-up of a 2026 Vercel incident reported that only non-sensitive variables were exposed; whatever the details, this flag is free and limits the blast radius of a dashboard or integration compromise. Also review which third-party integrations have access to your team and remove the ones you don't use.

### 14. No long-lived cloud keys: OIDC federation
Vercel can issue short-lived OIDC tokens that AWS, GCP or Azure trust directly, so a deployment assumes a narrowly scoped role instead of carrying a permanent access key. Nothing to leak, nothing to rotate.

### 15. Protect previews
Turn on **Deployment Protection** for preview deployments (Vercel Authentication or a password), so feature branches with test data and debug flags aren't public. For CI and uptime checks, use the protection-bypass mechanism or trusted OIDC callers instead of turning protection off.

### 16. Turn on Skew Protection
Old browser tabs keep calling the server actions and API routes of the version they loaded. Skew Protection pins them to the matching deployment, so a deploy that changes an input schema doesn't hand old clients a code path that skips new validation.

## Cloudflare

### 17. Rate limit inside the Worker with the Rate Limiting binding
```toml
# wrangler.toml
[[ratelimits]]
name = "AI_LIMITER"
namespace_id = "1001"
simple = { limit = 20, period = 60 }
```
```ts
const { success } = await env.AI_LIMITER.limit({ key: userId });
if (!success) return new Response("Too many requests", { status: 429 });
```
Counters live at the edge, so there's no D1 or KV write per request. Key by user id for logged-in routes and by a hash of the IP for public forms. Keep the D1 cost cap from [chapter 2](02-scope-and-stack.md) as the hard money limit; this binding is the fast first line.

### 18. Put admin panels and previews behind Cloudflare Access
Zero Trust **Access** puts an identity check (Google, GitHub, one-time email PIN) in front of any hostname or path, before the request reaches your code. Use it for `/admin`, staging, preview Workers and internal tools. In the Worker, verify the `Cf-Access-Jwt-Assertion` header against your team's public keys so the check can't be skipped by calling the Worker URL directly. The free plan covers small teams.

### 19. Turn on leaked-credentials detection and managed rules
The WAF can flag login requests that use username/password pairs known from breaches and add a header your Worker reads (`Exposed-Credential-Check`), so you can force a password reset or a second factor for exactly those logins. Enable the free managed ruleset too, and add custom rules that block junk paths (`/wp-admin`, `/.env`, `/.git`) and challenge sign-up traffic from countries you don't serve.

### 20. Turnstile everywhere a human submits, validated server-side
Turnstile is free and invisible for most users. Validate every token with the siteverify API on the server and check `hostname` and `action` in the response, as the example Worker does ([chapter 7](07-forms-and-abuse.md)). For whole pages, use **pre-clearance** so a solved challenge also satisfies your WAF rules.

### 21. Secrets: `wrangler secret`, Secrets Store, and a narrow deploy token
Secrets go in with `wrangler secret put` (or the account-level **Secrets Store** to share one value across Workers), never in `wrangler.toml` or `[vars]`. The API token CI uses to deploy should be scoped to "Workers Scripts: Edit" on one account, not a global key, and should have a client IP filter and an expiry.

### 22. D1 Time Travel and R2 safety
D1 keeps point-in-time history (30 days on paid plans): practise `wrangler d1 time-travel restore` once so you know the command before you need it. Keep R2 buckets private, serve files through short-lived presigned URLs or a Worker that checks the session, and set a lifecycle rule that deletes temporary uploads.

### 23. Email authentication on every domain you own
Even domains that never send mail should publish `v=spf1 -all` and a DMARC `p=reject` record, so nobody can spoof them. For sending domains, start DMARC at `p=none` with reports, then move to `quarantine` and `reject` once the reports are clean ([chapter 18](18-domains-dns-and-email.md)).

## Checklist
- [ ] Custom access token hook with tenant and role claims; RLS reads `auth.jwt()`
- [ ] Restrictive `aal2` policy on admin and billing tables; Auth version checked
- [ ] `(select auth.uid())` in every policy, indexes on policy columns
- [ ] Leaked password protection, CAPTCHA, refresh rotation, unused sign-in methods off
- [ ] Only needed schemas exposed, GraphQL off if unused, network restrictions, SSL enforced
- [ ] Secrets in Vault or function secrets
- [ ] Security Advisor linter in CI
- [ ] Private buckets with object RLS and short signed URLs
- [ ] PITR on and a restore tested this quarter
- [ ] `checkRateLimit` keyed by user on expensive routes
- [ ] BotID on sign-up, checkout, forms and AI endpoints
- [ ] WAF rules for junk paths; Attack Challenge Mode in the runbook
- [ ] Every secret marked Sensitive; unused integrations removed
- [ ] OIDC federation instead of cloud access keys
- [ ] Preview deployments protected
- [ ] Skew Protection on
- [ ] Workers Rate Limiting binding keyed by user on expensive routes
- [ ] Cloudflare Access on admin, staging and previews; Access JWT verified in the Worker
- [ ] Leaked-credentials detection, managed rules and junk-path rules on
- [ ] Turnstile validated server-side with hostname and action checks
- [ ] Secrets via wrangler/Secrets Store; deploy token scoped, IP-filtered, expiring
- [ ] D1 Time Travel restore practised; R2 private with presigned URLs
- [ ] SPF `-all` + DMARC `reject` on non-sending domains

## Further reading
Supabase docs: Auth Hooks, Multi-Factor Authentication, RLS performance, Vault, Database Advisors, Storage access control, PITR · Vercel docs: Rate Limiting SDK, BotID, WAF custom rules, Sensitive environment variables, OIDC federation, Deployment Protection, Skew Protection · Cloudflare docs: Workers Rate Limiting, Access (validate JWTs), Leaked credentials detection, Turnstile, Secrets Store, D1 Time Travel, R2 presigned URLs.

---

[← Automation platforms](20-automation-platforms.md) · [Contents](../README.md#contents) · [Advanced techniques →](22-advanced-techniques.md)
