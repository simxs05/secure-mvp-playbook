# 25 · Platform and runtime checks: dashboard settings and the deployed app

The tests and gates in this repo prove that the **code** does the right thing. They say nothing about the switches outside the code: a Supabase project with email confirmation off, a public storage bucket, a Vercel secret saved as a readable variable, previews open to the internet, a Cloudflare zone on "Flexible" SSL, a domain with no DMARC record. Those settings live in dashboards, change with one click, and are never part of a pull request. They are also where real incidents start.

This chapter adds two small tools that close that gap, and a workflow that runs them every week:

| Tool | What it checks | How |
| --- | --- | --- |
| [`tools/platform-check/`](../tools/platform-check/platform-check.mjs) | Supabase, Vercel and Cloudflare settings against this playbook (35 checks) | Reads each platform's official management API with a token you give it. GET requests only |
| [`tools/runtime-canary/`](../tools/runtime-canary/canary.mjs) | What the deployed app actually sends: headers, cookies, webhook and CSRF rejection, honeypot, `/healthz`, `TRACE` (11 checks) | Black-box HTTP requests to your base URL. No credentials, nothing that changes data |
| [`.github/workflows/platform-check.yml`](../.github/workflows/platform-check.yml) | Runs both tools' unit tests on every pull request and push, and the live checks weekly and on demand | Live steps run only when their secrets exist; results go to the job summary and to GitHub code scanning (SARIF) |

Both tools are plain Node 22 scripts with no dependencies, like the [security gates](24-security-gates.md).

## Running them

```bash
# Platform settings. Each provider runs only if its variables are set; the others are reported as unknown.
export SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=abcdefghijklmnopqrst
export VERCEL_TOKEN=... VERCEL_PROJECT_ID=prj_...           # VERCEL_TEAM_ID=team_... if the project is in a team
export CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=...      # CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_WORKER_NAME for the workers.dev check
node tools/platform-check/platform-check.mjs                # all three; or name some: supabase vercel cloudflare
node tools/platform-check/platform-check.mjs --json
node tools/platform-check/platform-check.mjs --sarif platform-check.sarif --strict

# The deployed app.
CANARY_BASE_URL=https://app.example.com node tools/runtime-canary/canary.mjs
node tools/runtime-canary/canary.mjs --base-url https://staging.example.com --skip canary.honeypot-404 --json

# The tools' own tests (recorded API responses and a local stub server; no network).
node --test tools/platform-check/test/*.test.mjs tools/runtime-canary/test/*.test.mjs
```

Every result is **pass**, **fail** or **unknown**, with the value that was expected, the value that was found, and a fix that points to the chapter that explains the setting. **Unknown is never a pass.** It means the credentials were not set, the token lacked a permission, the API returned an error or left out a field, or the feature is not on your plan. With `--strict`, unknown fails the run too.

Exit codes for both tools: `0` nothing failed, `1` a check failed (or, with `--strict`, was unknown), `2` configuration error (an unknown flag, a token without its project id, a malformed id, a non-https base URL).

### What the tools guarantee about themselves

- **Read-only.** platform-check sends every request through one function that throws before `fetch` is called for any method other than GET, and refuses a request body. The runtime canary has a fixed list of allowed requests (`GET` anywhere, `TRACE /`, and `POST` only to the two probe paths) and refuses anything else before it connects. Both guards have tests.
- **Tokens go only where they belong.** platform-check sends a token only to `api.supabase.com`, `api.vercel.com` or `api.cloudflare.com` over HTTPS, refuses redirects (a redirect could carry the `Authorization` header elsewhere), and refuses paths that point at another host.
- **Tokens and secrets never reach the output.** Tokens come only from environment variables. Error messages are built from the status, the path and the provider's short error message, then redacted. Some API responses contain secrets (the Supabase auth config holds SMTP and OAuth secrets, the PostgREST config holds the JWT secret, Vercel's variable list holds the value of every plain variable), so each response is reduced to the few fields the checks read as soon as it arrives, and the rest is dropped. Tests plant secret values in the recorded responses and fail if any of them appears in the table, the JSON or the SARIF.

## Least-privilege tokens

Use a separate token for this job, with the narrowest scope each platform offers, stored only in GitHub Actions secrets (never in the repo, a `.env` file that gets committed, or a chat).

**Supabase.** Create a **scoped personal access token** in your account's Access Tokens page: scope it to the one project, start from "No access" and grant **Read** on exactly these permissions: Auth config, Network restrictions, SSL enforcement, Backups, Data API config, Storage, Advisors. Supabase's own guidance warns that the "Read-only" preset includes secrets such as API keys, so don't use the preset. Be aware that **Read on Auth config and Data API config can still read secrets**, because those responses include the SMTP password, OAuth client secrets and the JWT secret. platform-check discards them, but the token itself can read them: treat it as a production secret and put it in the rotation schedule in [operations](operations.md). A token's scope can't be changed later; delete it and create a new one.

**Vercel.** Vercel has no read-only token. Create a **project-scoped** token (Account Settings > Tokens: pick the team, then the project) with the shortest expiration you can live with. A project-scoped token can read and write that project, so it is as sensitive as a deploy token. If the project is in a team, set `VERCEL_TEAM_ID`.

**Cloudflare.** Create a **custom API token** (not the Global API Key) with these permissions, limited to the one zone: **Zone > Zone Settings > Read** and **Zone > DNS > Read** (DNS records and DNSSEC). Add **Account > Workers Scripts > Read** only if you want the workers.dev check, and set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_WORKER_NAME`. Give it a TTL. These permissions are read-only.

**In GitHub.** Add the three tokens as repository **secrets** (`SUPABASE_ACCESS_TOKEN`, `VERCEL_TOKEN`, `CLOUDFLARE_API_TOKEN`). The ids are not secret, so add them as repository **variables**: `SUPABASE_PROJECT_REF`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_WORKER_NAME`, `CANARY_BASE_URL`. The live job runs only on the weekly schedule and on manual runs, never on pull requests, and each step runs only if its secret or variable is set. Secrets are passed to the run steps that need them through `env`, never to a third-party action. The job's `security-events: write` permission exists only for the SARIF upload step, which runs only if a SARIF file was written.

## The platform checks

Each check names the official API reference it reads. Every endpoint and field below was checked against the provider's published OpenAPI document ([Supabase](https://api.supabase.com/api/v1-json), [Vercel](https://openapi.vercel.sh/), [Cloudflare](https://github.com/cloudflare/api-schemas)) on 2026-12-22. Providers change their APIs; if a field disappears, the check reports unknown rather than guessing.

### Supabase (Management API)

| Check | Severity | Passes when | Reads | Chapter |
| --- | --- | --- | --- | --- |
| `supabase.auth.leaked-password-protection` | medium | `password_hibp_enabled` is true (paid plans) | [auth config](https://supabase.com/docs/reference/api/v1-get-auth-service-config) | [21](21-advanced-platforms.md) §4 |
| `supabase.auth.password-min-length` | medium | `password_min_length` is 8 or more | auth config | 21 §4 |
| `supabase.auth.email-confirmation` | medium | `mailer_autoconfirm` is false, or email sign-in is off | auth config | 21 §4 |
| `supabase.auth.jwt-expiry` | medium | `jwt_exp` is at most 3600 seconds | auth config | [15](15-supabase.md) §4 |
| `supabase.auth.mfa-available` | medium | TOTP (or WebAuthn) enroll and verify are both on | auth config | 21 §2 |
| `supabase.auth.site-url` | high | `site_url` parses as an `https://` URL that is not localhost (catches `ttps://`) | auth config | 15 §4 |
| `supabase.auth.redirect-allow-list` | high | No `uri_allow_list` entry has a wildcard in the host or uses plain http (except localhost) | auth config | 15 §4 |
| `supabase.auth.refresh-token-rotation` | medium | `refresh_token_rotation_enabled` is true | auth config | 21 §4 |
| `supabase.auth.anonymous-sign-ins-off` | low | `external_anonymous_users_enabled` is false | auth config | 21 §4 |
| `supabase.auth.secure-email-change` | low | `mailer_secure_email_change_enabled` is true | auth config | 15 §4 |
| `supabase.auth.captcha` | low | `security_captcha_enabled` is true | auth config | 21 §4 |
| `supabase.db.network-restrictions` | medium | Allowed CIDRs are set and don't include `0.0.0.0/0` or `::/0`; unknown if the plan has no network restrictions | [network restrictions](https://supabase.com/docs/reference/api/v1-get-network-restrictions) (beta) | 21 §5 |
| `supabase.db.ssl-enforced` | high | `currentConfig.database` is true | [SSL enforcement](https://supabase.com/docs/reference/api/v1-get-ssl-enforcement-config) (beta) | 21 §5 |
| `supabase.db.pitr` | low | `pitr_enabled` is true (paid add-on) | [backups](https://supabase.com/docs/reference/api/v1-list-all-backups) | 21 §9 |
| `supabase.db.recent-backup` | medium | PITR is on, or a `COMPLETED` backup is less than 7 days old | backups | [11](11-backups.md) |
| `supabase.api.graphql-not-exposed` | low | The exposed schemas (`db_schema`) don't include `graphql_public` | [PostgREST config](https://supabase.com/docs/reference/api/v1-get-postgrest-service-config) | 21 §5 |
| `supabase.storage.no-public-buckets` | high | Every bucket has `public: false` | [buckets](https://supabase.com/docs/reference/api/v1-list-all-buckets) | 15 §6 |
| `supabase.advisors.no-security-errors` | high | The Security Advisor reports no lint at level `ERROR` (warnings are counted, not failed) | [security advisors](https://supabase.com/docs/reference/api/v1-get-security-advisors) (experimental) | 21 §7 |

The low-severity checks are product decisions: if you use anonymous sign-ins or GraphQL on purpose, the failure is expected. Write it down as an accepted risk rather than ignoring the report.

### Vercel (REST API)

| Check | Severity | Passes when | Reads | Chapter |
| --- | --- | --- | --- | --- |
| `vercel.env.secrets-write-only` | high | Every variable named like a secret (`SECRET`, `TOKEN`, `PASSWORD`, `PRIVATE`, `API_KEY`, `SERVICE_ROLE`, `DATABASE_URL`, ...) is a Secret: `visibility: secret` or type `sensitive` | [project env vars](https://vercel.com/docs/rest-api/reference/endpoints/projects/retrieve-the-environment-variables-of-a-project-by-id-or-name) | 21 §13 |
| `vercel.env.no-public-secret-names` | high | No `NEXT_PUBLIC_` name looks like a secret (same word list as the diff guard) | project env vars | [16](16-vercel.md) §5 |
| `vercel.deployment-protection` | high | `ssoProtection` (Vercel Authentication) or `passwordProtection` is set; every value the API defines covers previews | [project](https://vercel.com/docs/rest-api/reference/endpoints/projects/find-a-project-by-id-or-name) | 16 §6 |
| `vercel.firewall-enabled` | medium | `security.firewallEnabled` is true | project | 21 §12 |
| `vercel.attack-challenge-mode` | note | Always passes; reports `security.attackModeEnabled` so you notice it left on | project | 21 §12 |
| `vercel.git-fork-protection` | medium | `gitForkProtection` is true (pull requests from forks need a team member's approval before they deploy) | project | 16 |
| `vercel.skew-protection` | low | `skewProtectionMaxAge` is above 0 | project | 21 §16 |

The variable list is paginated; if the project has more variables than the first page, the result says "first page only".

### Cloudflare (API v4)

| Check | Severity | Passes when | Reads | Chapter |
| --- | --- | --- | --- | --- |
| `cloudflare.ssl-strict` | high | Zone setting `ssl` is `strict` | [zone setting](https://developers.cloudflare.com/api/resources/zones/subresources/settings/methods/get/) | [18](18-domains-dns-and-email.md) |
| `cloudflare.always-use-https` | medium | `always_use_https` is `on` | zone setting | [05](05-csrf-and-headers.md) |
| `cloudflare.min-tls-1-2` | medium | `min_tls_version` is `1.2` or `1.3` | zone setting | 05 |
| `cloudflare.hsts` | low | `security_header.strict_transport_security` is enabled with `max_age` of at least 15552000 | zone setting | 05 |
| `cloudflare.browser-integrity-check` | low | `browser_check` is `on` | zone setting | 21 |
| `cloudflare.dnssec` | medium | DNSSEC status is `active` | [DNSSEC](https://developers.cloudflare.com/api/resources/dns/subresources/dnssec/methods/get/) | 18 |
| `cloudflare.dmarc` | high | Exactly one `v=DMARC1` TXT record at `_dmarc.<zone>`, with `p=quarantine` or `p=reject` | [DNS records](https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/list/) | 18, 21 §23 |
| `cloudflare.spf` | medium | Exactly one `v=spf1` TXT record at the apex, ending in `-all` or `~all` | DNS records | 18 |
| `cloudflare.caa` | medium | At least one CAA record at the apex | DNS records | 18 |
| `cloudflare.workers-dev-off` | medium | The Worker's `workers.dev` route and its preview URLs are both off | [Worker subdomain](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/subdomain/methods/get/) | 21 §18 |

The zone name for the DNS checks comes from [GET zone](https://developers.cloudflare.com/api/resources/zones/methods/get/). The HSTS check is low severity because the example Worker sends HSTS itself; the runtime canary checks the header browsers actually receive. DMARC at `p=none` fails on purpose: it is the right first step of the ramp in chapter 18, and the failure is the reminder to finish the ramp.

## The runtime canary

Run it against staging after each deploy and against production on the schedule. Defaults match the [example Worker](../examples/worker/src/index.ts); change the paths with `--webhook-path`, `--csrf-path`, `--health-path` and `--honeypot-path`.

| Check | Severity | Request | Passes when | Chapter |
| --- | --- | --- | --- | --- |
| `canary.csp-script-src` | high | `GET /healthz` and a random unknown path | The CSP's script policy (`script-src`, or `default-src` without it) has no `'unsafe-inline'` or `'unsafe-eval'` | 05 |
| `canary.csp-frame-ancestors` | medium | same | The CSP has a `frame-ancestors` directive | 05 |
| `canary.hsts` | high | same | `Strict-Transport-Security` with `max-age` of at least 180 days | 05 |
| `canary.nosniff` | medium | same | `X-Content-Type-Options: nosniff` | 05 |
| `canary.no-version-leak` | low | every response | No `X-Powered-By`, and no version number in `Server` | 05 |
| `canary.cookies` | high | every response | Every `Set-Cookie` is `__Host-`, `Secure`, `HttpOnly`, `SameSite` (not `None`), without `Domain`. Unknown if no cookie was set; `--ignore-cookie NAME` skips cookies a CDN adds | [04](04-sessions-and-login.md) |
| `canary.webhook-unsigned-rejected` | high | `POST /api/webhooks/email` with no signature and the body `{"type":"canary.probe"}` | 400, 401 or 403 | [08](08-webhooks.md) |
| `canary.cross-site-post-rejected` | high | `POST /api/admin/logout` with `Origin: https://canary.invalid`, `Sec-Fetch-Site: cross-site` and no cookie | 401 or 403 | 05 |
| `canary.honeypot-404` | low | `GET /.env` | Same 404 status, content type and body as the unknown path | [22](22-advanced-techniques.md) §3 |
| `canary.healthz-minimal` | medium | `GET /healthz` | 200 or 503, a JSON object with only `ok` (boolean) and `db` | [13](13-monitoring-and-incidents.md) |
| `canary.trace-disabled` | low | `TRACE /` | Any status outside 2xx, and the request is not echoed back | 05 |

Notes on what these requests do:
- **None of them changes data.** The webhook body names an event type the Worker ignores, so even a Worker that skipped signature checks would only record one event id. The cross-site POST carries no session, so there is nothing to log out.
- **The cross-site probe without a session usually gets 401, not 403**, because the Worker checks the session before CSRF. That still proves the route refuses a cross-site request, but not that the CSRF layer itself works; the Worker's tests prove that part. Testing it live needs a signed-in test admin, which the canary deliberately doesn't have.
- **`GET /.env` trips the honeypot on purpose** (chapter 22): it writes an audit row and raises a honeypot alert. That doubles as a weekly test of your alerting. If it is noise, use `--skip canary.honeypot-404`.
- **http is accepted only for localhost.** Run it against `npx wrangler dev` to try it: on the example Worker in mock mode, 10 checks pass and `canary.cookies` is unknown, because no route sets a cookie without signing in.

## Manual checks (no API, or not verified)

These settings matter as much as the ones above, but platform-check doesn't read them, either because there is no public API for them or because we could not verify the endpoint and field in the official API documentation. Check them by hand, monthly, with the [operations checklist](operations.md):

- **Every platform:** 2FA on every account with access, and the organisation or team setting that requires it ([chapter 03](03-accounts-and-2fa.md)); who has access, and offboarding.
- **Supabase:** the custom access token hook never throws (code, chapter 15); secrets in Vault rather than tables (chapter 21 §6); session time-box and inactivity timeout where your plan offers them; a real restore drill (chapter 11).
- **Vercel:** WAF custom rules and their contents, and bypass rules for machine endpoints (chapter 16 §8, chapter 21 §12); the "Separate Production Secret Values" team policy; that previews use preview-only credentials and a separate database (chapter 16 §6); which integrations can access the team (chapter 21 §13); OIDC federation instead of cloud keys (chapter 21 §14).
- **Cloudflare:** registrar transfer lock (chapter 18); DKIM (the selector is provider-specific), MTA-STS and TLS-RPT; Access policies in front of `/admin`, staging and previews (chapter 21 §18); leaked-credentials detection and managed WAF rules (chapter 21 §19); R2 buckets private (chapter 21 §22); the deploy token's own scope and expiry (chapter 21 §21).
- **The app:** CSRF with a real session, rate limits (testing them means sending many requests, which is not harmless), and anything behind sign-in.

## What these checks do NOT prove

- **They check settings, not behaviour.** A setting can be correct and still be bypassed (a wildcard you meant, an RLS policy that is wrong). The tests and the [threat model](threat-model.md) still matter.
- **A pass is a snapshot.** It is true at the moment of the run. Someone can change a toggle the minute after; the weekly schedule shortens that window, it doesn't close it.
- **Unknown is not pass.** A token without a permission, a plan without a feature, or an API that changed all show up as unknown. Read them.
- **The canary sees only the routes it requests, without signing in.** Problems behind authentication, on other routes, or for some visitors only are not seen.
- **Provider APIs change.** Endpoints marked beta or experimental (Supabase network restrictions, SSL enforcement, security advisors) may change or disappear. The checks report unknown when that happens, but someone has to notice and update them.
- **None of this is an audit or a penetration test.**

## Common mistakes

- Using a full-access token "because it was easier". Scope it to one project or zone and keep it in CI secrets only.
- Treating a weekly green run as permission to skip the [launch checklist](../checklists/launch-checklist.md). The tools cover a subset of it.
- Silencing a failure by deleting the check instead of fixing the setting or recording an accepted risk with an owner and a date.
- Running the canary against production with `--skip` for everything that fails.

## Checklist

- [ ] A scoped, least-privilege token for each platform you use, stored as a GitHub Actions secret, with its ids as variables
- [ ] The weekly `platform-check` workflow runs green, or every failure and unknown is an accepted risk with an owner and a date
- [ ] The runtime canary runs against staging after each deploy and against production weekly
- [ ] The manual checks above are on the monthly [operations](operations.md) checklist
- [ ] The tokens are in the secret inventory and rotation schedule

## Further reading

[Supabase Management API reference](https://supabase.com/docs/reference/api/introduction) and [scoped personal access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens) · [Vercel REST API](https://vercel.com/docs/rest-api), [access tokens](https://vercel.com/docs/accounts/access-tokens) and [Config and Secret environment variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables) · [Cloudflare API reference](https://developers.cloudflare.com/api/) and [creating an API token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) · [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) (`workers_dev`, `preview_urls`) · GitHub docs on uploading SARIF to code scanning · OWASP Secure Headers Project.

---

[← Security gates](24-security-gates.md) · [Contents](../README.md#contents)
