# Operations: keys, routines and runbooks

The chapters say what to build. This page is what you do after launch, on a calendar, so the controls keep working. Everything here is written against the example code in [`examples/`](../examples). Where a step needs something the examples don't ship, it says so.

## 1. Key and secret inventory

One row per secret in the example stack. Copy this table into your own repo and keep it current: a rotation you can't list is a rotation you won't do ([chapter 06](06-secrets-and-keys.md)).

"Who can read it" means who can see or change the value. Secrets set with `wrangler secret put` or marked Sensitive in Vercel cannot be read back from the dashboard, so the real answer is "anyone with deploy rights on that project can replace it, and the running code can read it".

### Worker ([`src/env.ts`](../examples/worker/src/env.ts), [`.dev.vars.example`](../examples/worker/.dev.vars.example))

| Name | Where it lives | Who can read it | Rotate | How |
|---|---|---|---|---|
| `WEBHOOK_SECRET` | Cloudflare Worker secret | The Worker; Cloudflare account admins can replace it | 6 months, and when someone with access leaves | Two-secret overlap with `WEBHOOK_SECRET_PREVIOUS`: [runbook 3](#3-runbook-rotate-the-webhook-secret-without-downtime) |
| `WEBHOOK_SECRET_PREVIOUS` | Worker secret, only during a rotation | Same | Delete when the rotation ends | `wrangler secret delete WEBHOOK_SECRET_PREVIOUS` |
| `DATA_KEK` | Worker secret, plus the three backup copies from [chapter 11](11-backups.md) | The Worker; whoever holds the backup copies | Yearly, and at once if it may have leaked | `DATA_KEK_PREVIOUS` + `rewrapUserKeys()`: [runbook 4](#4-runbook-rotate-the-master-key-data_kek) |
| `DATA_KEK_PREVIOUS` | Worker secret, only during a rotation | Same | Delete when `rewrapUserKeys()` reports 0 rewrapped | `wrangler secret delete DATA_KEK_PREVIOUS` |
| `TURNSTILE_SECRET` | Worker secret | The Worker; Cloudflare dashboard users with Turnstile access | 6 months | Rotate in the Turnstile dashboard, then `wrangler secret put TURNSTILE_SECRET`. Check the provider's overlap period before you start. |
| `EMAIL_SEND_KEY` | Worker secret | The Worker; email provider account admins | 6 months | Create a new sending-only key, `wrangler secret put EMAIL_SEND_KEY`, send a test, then delete the old key at the provider |
| `IP_HASH_KEY` | Worker secret | The Worker | Yearly | `openssl rand -base64 32`, `wrangler secret put IP_HASH_KEY`. Hashes made before and after won't match, so you lose IP correlation across the change. Note the date. |
| `CANARY_API_KEY` | Worker secret, plus the decoy location you planted it in | The Worker; anyone who finds the decoy (that is the point) | When it fires, or when you move the decoy | New random value in both places. A key that has fired is burned. |
| `ALERT_WEBHOOK_URL` | Worker secret (the URL is the credential) | The Worker; chat workspace admins | When someone leaves, or if it shows up anywhere | Create a new incoming webhook, put it, delete the old one, run the alert test in [section 2](#2-routine-checks) |
| `ALERT_WEBHOOK_SECRET` | Worker secret, and your alert receiver | The Worker and the receiver | 6 months | Set the new value in the receiver first if it accepts two, then in the Worker |

Not secrets, kept in `wrangler.toml` `[vars]`: `MODE` (`"live"`), `APP_ORIGIN` (your `https` origin; the Worker answers `503` without it), `EMAIL_FROM`, `AI_DAILY_CAP_USD`, `ERROR_SPIKE_THRESHOLD`. `ALLOW_MOCK` and `MODE=mock` belong only in the git-ignored `.dev.vars` (see `examples/worker/.dev.vars.example`).

### Next.js on Vercel ([`.env.example`](../examples/vercel/.env.example), [`lib/env.ts`](../examples/vercel/lib/env.ts))

| Name | Where it lives | Who can read it | Rotate | How |
|---|---|---|---|---|
| `CRON_SECRET` | Vercel env, marked Sensitive, production only | Server code; Vercel project members can replace it | 6 months | New value of at least 32 random characters, set it, redeploy. Vercel sends it as the cron bearer token; one run may fail during the switch. |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel env, Sensitive, server only, never `NEXT_PUBLIC_` | Server code; Vercel and Supabase project admins | 6 months, and at once if it appears in a bundle, log or repo | With Supabase's newer API keys, create a second secret key, deploy it, then revoke the old one. A legacy JWT `service_role` key only rotates by rotating the project's JWT secret, which also signs out every user: plan for it. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel env, public by design | Everyone (it ships to browsers) | With the JWT secret or publishable key | It is safe only because RLS and grants hold ([chapter 15](15-supabase.md)) |
| `NEXT_PUBLIC_SUPABASE_URL`, `DB_HOST` | Vercel env | Everyone | Not a secret | |

### Outside the example env

| Name | Where it lives | Rotate | How |
|---|---|---|---|
| Supabase database password | Supabase dashboard, your password manager | When someone with access leaves | Reset in the dashboard; update every server that connects directly |
| Backup encryption key | CI secret store, password manager, offline copy ([chapter 11](11-backups.md)) | When someone with access leaves | New key for new backups; keep the old one until every backup it encrypts has expired |
| Cloudflare / Vercel / GitHub API tokens | CI secret stores, your password manager | 90 days or the shortest expiry the provider offers | Scoped tokens with an expiry date; delete, don't just stop using |
| DKIM keys | Email provider and DNS | When the provider recommends ([chapter 18](18-domains-dns-and-email.md)) | Provider's rotation flow |

The repo's own CI needs no stored secrets: workflows use the built-in `GITHUB_TOKEN`, and the DAST job generates throwaway values per run.

## 2. Routine checks

Put these in a recurring calendar entry with a named owner. Each one should take minutes, not hours. Write the date and the result in a log you keep with the incident plan.

In this repo, [`hygiene.yml`](../.github/workflows/hygiene.yml) opens one "Monthly security hygiene" issue on the 1st of each month with the monthly list below, the secret inventory above as a rotation reminder, and the lookups it can do for you: Scorecard score, `npm audit` per example, open Dependabot PRs, and the age of the ZAP image and atheris pins ([chapter 27](27-supply-chain.md)). Preview it with `node scripts/hygiene-issue.mjs --dry-run --offline`.

### Monthly

- [ ] Read open Dependabot PRs and GitHub security advisories for every package directory; merge or close each one with a reason.
- [ ] Check that the last CodeQL, gitleaks, dependency review and DAST runs on `main` are green.
- [ ] Cost review: provider bills against last month, and the `spend` table against `AI_DAILY_CAP_USD`. Any day that hit the cap needs an explanation.
- [ ] DMARC aggregate reports: any source sending as your domain that you don't recognise? Any legitimate sender failing alignment?
- [ ] Alert test: trigger one alert on purpose (for example, request the canary key from a test client against a staging Worker) and confirm it reaches the channel. An alert route that silently broke is the most common monitoring failure.
- [ ] Skim the audit log for admin actions nobody remembers doing.

### Quarterly

- [ ] Access review: list everyone with access to Cloudflare, Vercel, Supabase, GitHub, the email provider, DNS and the registrar. Remove anyone who doesn't need it. Confirm 2FA on every account ([chapter 03](03-accounts-and-2fa.md)).
- [ ] List every API token and deploy key; delete unused ones; check expiry dates.
- [ ] Restore drill with `restore-drill.sh` ([runbook 5](#5-runbook-restore-drill)). Record the time.
- [ ] Re-read this inventory against `env.ts` and `.env.example`. Any variable missing from the table is a secret nobody will rotate.
- [ ] Check that `security.txt` has not passed its `Expires:` date.

### Yearly

- [ ] Rotate every secret marked 6 months or yearly above (or do half each half-year).
- [ ] Rotate `DATA_KEK` ([runbook 4](#4-runbook-rotate-the-master-key-data_kek)).
- [ ] A full restore drill using only the offline and password-manager copies of the backup key ([chapter 11](11-backups.md)).
- [ ] 30-minute incident drill with [`templates/INCIDENT-RESPONSE.md`](../templates/INCIDENT-RESPONSE.md): pick a scenario (canary key fired, service-role key in a bundle), walk the steps, time them, fix whatever slowed you down.
- [ ] Re-read the [threat model](threat-model.md) and the [profile](threat-models/README.md) for your app type. New features since last year usually mean new rows.

## 3. Runbook: rotate the webhook secret without downtime

How the code supports it: `emailWebhook()` in [`src/index.ts`](../examples/worker/src/index.ts) calls `verifyWebhook(raw, headers, [env.WEBHOOK_SECRET, env.WEBHOOK_SECRET_PREVIOUS])`. [`verifyWebhook`](../examples/worker/src/webhook-verify.ts) drops unset secrets, then accepts the request if any `v1,` signature in the header matches any configured secret. It fails closed when no secret is set. Tests: *accepts when one of several rotated signatures matches* and *accepts the previous secret while a rotation is in progress, and only then* in [`test/security.test.ts`](../examples/worker/test/security.test.ts).

Steps, from `examples/worker`:

1. **Keep the old secret valid.** Copy the current value from the provider's dashboard (Wrangler can't read it back) and set it as the previous secret:
   ```sh
   npx wrangler secret put WEBHOOK_SECRET_PREVIOUS   # paste the CURRENT secret
   ```
   Nothing changes yet: both slots hold the same value.
2. **Rotate at the provider.** Use its "rotate signing secret" action and copy the new value. Providers built on Standard Webhooks / Svix keep signing with the old secret for a while, and may send both signatures in one header; either way the Worker still accepts the old one.
3. **Switch the Worker to the new secret:**
   ```sh
   npx wrangler secret put WEBHOOK_SECRET            # paste the NEW secret
   ```
   Each `secret put` deploys a new version at once. From now on, signatures made with either secret pass.
4. **Verify.** Send a test event from the provider's dashboard. It must return 200. Search the Worker logs for `bad_signature` (HTTP 400) since step 2: there should be none. A provider that retries failed deliveries will resend anything that slipped through during the switch.
5. **End the overlap.** Wait until the provider no longer signs with the old secret and its retry window for older events has passed (check its documentation; a day is a common value). Then:
   ```sh
   npx wrangler secret delete WEBHOOK_SECRET_PREVIOUS
   ```
6. Record the date in the inventory.

If the old secret leaked, skip the waiting in step 5: delete the previous secret as soon as step 4 passes, and accept that a few retries may fail.

## 4. Runbook: rotate the master key (`DATA_KEK`)

How the code supports it ([`src/crypto-shred.ts`](../examples/worker/src/crypto-shred.ts)): each user's data key is stored wrapped by `DATA_KEK` (AES-KW) in `user_keys`. When unwrapping with `DATA_KEK` fails and `DATA_KEK_PREVIOUS` is set, the code tries the previous key. AES-KW has an integrity check, so the wrong key fails loudly instead of returning garbage. New data keys are always wrapped with `DATA_KEK`. `rewrapUserKeys(env, batchSize = 100)` walks `user_keys` in pages, leaves rows that already unwrap under the new key, and re-wraps the rest. Each `UPDATE` only applies if the row still holds the value it read, so a shred or a second concurrent run can't be undone. The encrypted user data itself never changes. Test: *re-wraps every data key under a new DATA_KEK without losing data* in [`test/advanced.test.ts`](../examples/worker/test/advanced.test.ts), which also checks that a second run reports 0 rewrapped.

**The order matters.** If you set the new `DATA_KEK` before `DATA_KEK_PREVIOUS` holds the old one, every read of existing data fails until you fix it.

1. **Generate the new key and store its backup copies first** (password manager and offline copy, [chapter 11](11-backups.md)). A master key that exists only in the Worker is a key you can lose:
   ```sh
   openssl rand -base64 32
   ```
2. **Keep the old key readable:**
   ```sh
   npx wrangler secret put DATA_KEK_PREVIOUS   # paste the CURRENT DATA_KEK
   ```
3. **Switch to the new key:**
   ```sh
   npx wrangler secret put DATA_KEK            # paste the NEW key
   ```
   Reads keep working (old rows fall back to the previous key). New users get keys wrapped by the new one.
4. **Re-wrap.** The example exports `rewrapUserKeys()` but does not expose it on a route or a cron, on purpose: it should not be callable from the internet. Call it from a one-off path you control, for example a temporary branch in the `scheduled()` handler, or a temporary admin route behind the session, CSRF check and audit log. Log the result. Run it until it returns `{ rewrapped: 0, ... }`. It is safe to run more than once.
   - If it throws, some row unwraps under neither key. Stop and investigate before step 5: that user's data is unreadable either way.
5. **Remove the old key from the Worker** and the temporary code path:
   ```sh
   npx wrangler secret delete DATA_KEK_PREVIOUS
   ```
   Then decrypt one known record as a check.
6. **Keep the old key with the backup keys until your oldest backup expires.** Backups taken before step 4 hold `user_keys` rows wrapped by the old key. Restoring one of them needs the old key, set again as `DATA_KEK_PREVIOUS`, then re-wrap. Destroy the old key only after the last backup that needs it is gone, and note the date.

If the old key leaked, rotate the same way but quickly, and treat it as an incident: anyone holding the old key and a copy of `user_keys` from before the rotation can read that data.

## 5. Runbook: restore drill

[`scripts/restore-drill.sh`](../examples/worker/scripts/restore-drill.sh) exports the D1 database, counts rows in every table, restores the dump into a scratch local database, and runs [`scripts/restore-drill.check.ts`](../examples/worker/scripts/restore-drill.check.ts) in the Workers runtime against a second throwaway copy. The checks: the dump loads into an empty database, every table has exactly the source's row count, the audit hash chain still verifies, today's migrations apply on top, and `/healthz` answers from the restored data.

From `examples/worker`:

```sh
npm ci
npx wrangler d1 migrations apply secure-mvp-example --local   # only if you have no local database yet
scripts/restore-drill.sh                                      # local source (default)
scripts/restore-drill.sh --remote --yes-read-production       # production source, restored locally
scripts/restore-drill.sh --keep                               # keep the temp dir for inspection
scripts/restore-drill.sh --db=my-database                     # a different database name
```

Safety built into the script:

- The source is the local database unless you pass **both** `--remote` and `--yes-read-production`. `--remote` alone exits with an error.
- Even with `--remote`, production is only read (`d1 export` and `SELECT COUNT`). The restore always goes to a local scratch database under a temporary directory.
- The dump holds personal data. The script sets `umask 077` and deletes the temporary directory on exit. With `--keep` it prints the path: delete it yourself when done.

**What "pass" looks like:** the script prints `row counts match` after step 3, the four Vitest checks pass, and the last line is `restore drill passed in <N>s`. Write `N` down: it is your measured recovery time for this database. Any other ending is a failed drill. Common causes: an empty export, row counts that differ after restore, or a broken audit chain (treat that one as a possible incident, see [section 6](#6-runbook-an-alert-fired)).

What the drill does **not** prove: that your off-site backup copy and its encryption key work (the script makes a fresh export), and that `DATA_KEK` decrypts the restored data. For the yearly drill, restore from the real stored backup with the offline key copy, and decrypt one known record.

## 6. Runbook: an alert fired

Alerts come from [`src/observability.ts`](../examples/worker/src/observability.ts). Each kind sends at most one message per 15 minutes; the next message says how many were suppressed. When `ALERT_WEBHOOK_SECRET` is set, check the signature on the alert before acting on it. Every alert is also a `warn` log line with event `alert`, so it is in Workers Logs even if the chat message never arrived.

Open [`templates/INCIDENT-RESPONSE.md`](../templates/INCIDENT-RESPONSE.md) for anything that looks like a breach. The first three actions per kind:

| Alert | Raised by | First three actions |
|---|---|---|
| `canary_key` | A request presented `CANARY_API_KEY` (`honeytoken.ts`) | 1. Treat it as a breach: start step 1 of the incident plan. 2. Find where that decoy was planted; everything stored in the same place is exposed, so rotate all of it. 3. Pull the audit log rows for the event (`honeypot.hit`) and the same keyed IP hash on real routes. |
| `honeypot` | A request to a decoy path such as `/.env` (`honeytoken.ts`) | 1. Look at the path and volume; a single scan is normal internet noise. 2. Search the audit log for the same keyed IP hash on real routes. 3. If it touched real routes or repeats, tighten edge bot rules or rate limits. |
| `audit_chain_broken` | The cron job in `wrangler.toml` (`runScheduledChecks`) found a row whose hash doesn't match | 1. Snapshot the database now, before anything else changes. 2. Compare the chain head with the last copy you anchored outside the app, and note `brokenAt`. 3. List who had database write access since the last good check; start the incident plan. |
| `error_spike` | `recordServerError()`: 5xx count in 5 minutes reached `ERROR_SPIKE_THRESHOLD` (default 20) | 1. Check the last deploy; roll back if the time lines up. 2. Check `/healthz` and provider status pages (database, email). 3. Read the error log lines; look for one route or one client causing most of them. |
| `cost_cap` | `reserveBudgetOrAlert()` refused a paid call at `AI_DAILY_CAP_USD` | 1. Find which label and which users drove the spend today (`spend` table, audit log). 2. If it looks like abuse, block the account or key and add a per-user limit. 3. Raise the cap only if the traffic is real, and write down why. |

After any alert that turned out to be real: write the short post-mortem from the incident template, and add the one control that would have caught it sooner.

---

[Contents](../README.md#contents) · [Monitoring and incidents](13-monitoring-and-incidents.md)
