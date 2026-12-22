# 22 · Advanced techniques: crypto-shredding, audit chains, canaries, GPC, CSP reports, DBSC, passkeys

The earlier chapters cover what every MVP needs. This one covers techniques that used to be "big company only" and now fit in a few hundred lines of code. Five of them are implemented and tested in the [example Worker](../examples/worker). The rest are browser features you turn on with a header or a library.

> Browser support, laws and library APIs in this chapter change often. Check each item against current primary sources before relying on it ([AGENTS.md](../AGENTS.md)).

## 1. Crypto-shredding: erase a user by destroying one key

**What goes wrong.** A user asks to be deleted (GDPR Art. 17). You delete their rows. Their data is still in last night's backup, in D1 Time Travel for 30 days, in a CSV export someone made, and in a log line. Restoring a backup brings the deleted user back. Going through every backup to remove one person is not practical.

**The fix.** Envelope encryption with one key per user:

```
DATA_KEK (secret store)  --wraps-->  per-user AES-256-GCM data key  (D1: user_keys, stored wrapped)
per-user data key        --encrypts-->  that user's sensitive fields  ("v1.<iv>.<ciphertext>")
```

To erase the user, delete their key row. Every copy of their ciphertext, wherever it is, becomes unreadable at the same moment. Backups keep holding encrypted bytes nobody can read.

**In the code.** [`src/crypto-shred.ts`](../examples/worker/src/crypto-shred.ts):

```ts
const token = await encryptForUser(env, userId, "free-text the user wrote");  // "v1.<iv>.<ct>"
const text  = await decryptForUser(env, userId, token);
await shredUser(env, userId, adminId);  // deletes the key row and writes "user.shredded" to the audit log
await decryptForUser(env, userId, token); // throws KeyShreddedError
```

Details that matter:
- The master key (`DATA_KEK`, 32 random bytes, base64) lives only in the secret store (`wrangler secret put DATA_KEK`). The code refuses to run without it instead of falling back to plaintext.
- Data keys are wrapped with AES-KW. The database never sees an unwrapped key or any plaintext.
- Each ciphertext is bound to its owner with AES-GCM additional data (`v1:<userId>`), so a ciphertext copied into another user's row fails to decrypt.
- A random 96-bit IV per encryption. Tampering with the IV, ciphertext or owner makes decryption throw.
- Key creation is race-safe (`INSERT OR IGNORE` then read back), so a user can't end up with data under two keys.
- The `v1.` prefix lets you change the format or rotate the master key later: re-wrap the data keys with the new KEK; the data itself doesn't change.

Tests: *round-trips and stores only the wrapped key*, *does not let one user's key decrypt another user's data*, *rejects tampered ciphertext*, *makes data unreadable after shredding*, *creates exactly one key under concurrent first writes*.

**Honest caveats.**
- **The key row is in your backups too.** Shredding is complete only after every backup and Time Travel window that still holds the `user_keys` row has expired. Keep backup retention short and written down, and tell the user that timeline. A stronger setup keeps the key table in a separate store with shorter retention than the data.
- **Regulators have not fully settled** whether destroying the key counts as erasure under GDPR. Many practitioners treat it as making the data permanently inaccessible, which is the goal of Art. 17, but it is not an official safe harbour. Use it together with deleting the rows you can delete, not instead.
- **Keep a record.** Write who shredded which user and when, without the erased data. `shredUser` writes a `user.shredded` row to the tamper-evident audit log for this reason.
- Encrypt only fields that need it (free text, notes, health or financial details). Encrypted columns can't be searched or indexed. Keep the email in plain form if you need to look users up, or store a keyed hash of it.

**Common mistakes.** Storing the KEK in `wrangler.toml` or the same database as the keys. Reusing an IV. Encrypting without authenticating (AES-CBC without a MAC). Logging plaintext "for debugging" before encryption. Forgetting that search indexes, caches and analytics hold copies too.

## 2. Tamper-evident audit logs

**What goes wrong.** An attacker or an insider with database access does something, then deletes or edits the audit rows that show it. An append-only table ([chapter 13](13-monitoring-and-incidents.md)) stops your app from changing rows. It does not stop someone with direct database access.

**The fix.** A hash chain. Each row stores the hash of the row before it, and its own hash:

```
hash = SHA-256( prev_hash + "\n" + canonical JSON of {at, actor, action, target, detail, ip} )
```

Change one byte in any row and its hash no longer matches. Delete a row and the next row's `prev_hash` points at nothing. `verifyAuditChain` walks the chain and returns the first broken row.

**In the code.** [`src/audit-log.ts`](../examples/worker/src/audit-log.ts). Every audit write in the example Worker (logins, exports, sign-out everywhere, shredding, honeypot hits) goes through `appendAudit`. IPs are stored only as keyed hashes.

**Concurrent appends.** SQLite can't compute SHA-256, so the hash is computed in the Worker from the last hash it read. Two requests could read the same last hash at once and fork the chain. Two guards stop that:
1. The insert is a compare-and-swap in one statement: `INSERT ... SELECT ... WHERE (newest hash) = ?prev`. If another append got in first, nothing is inserted and the loser re-reads and retries after a short random wait.
2. A unique index on `prev_hash`: two rows can never share a predecessor.

Tests: *verifies an intact chain*, *detects an edited row*, *detects a deleted middle row*, *does not fork under concurrent appends*.

**Common mistakes.**
- **Thinking the chain prevents tampering.** It detects it. Someone who can rewrite the whole table can recompute every hash. Anchor the head: once a day, send the latest hash somewhere the app can't write (an email to yourself, a separate account's storage, a signed commit). That also catches deletion of the newest rows, which the chain alone can't.
- Never running `verifyAuditChain`. Run it on a schedule and alert on `ok: false`.
- Putting secrets or raw personal data in `detail`. The log is kept for a year or more.
- A database trigger that blocks `UPDATE`/`DELETE` on the table is a useful extra layer, but whoever can drop the trigger can bypass it. That is why the chain exists.

## 3. Honeytokens and canaries

**What goes wrong.** Most intrusions are noticed weeks later, if at all. Scanners probe `/.env` and `/wp-admin` all day; an intruder who found an old config file tries the key in it. None of this is visible unless something is watching.

**The fix.** Tripwires that no legitimate user ever touches:
- **Decoy paths**: `/.env`, `/.git/config`, `/wp-admin`, `/admin/backup.sql`, `/api/internal/export`. Any request is a scanner or an intruder.
- **A canary API key** (`CANARY_API_KEY`): a realistic-looking key planted where only someone inside would find it: an old `.env` in a private repo, a note in the password manager, a fake "backup credentials" file. Any request that presents it means that place was compromised.

A hit writes `honeypot.hit` to the audit chain (path without query string, method, trimmed user agent, keyed hash of the IP) and returns the same `404 {"error":"not_found"}` as any unknown path, so the visitor learns nothing.

**In the code.** [`src/honeytoken.ts`](../examples/worker/src/honeytoken.ts), wired at the top of the router in [`src/index.ts`](../examples/worker/src/index.ts), before any route or auth. Tests: *answers a decoy path with a normal 404 and logs a hashed IP*, *caps logging for a noisy scanner*, *leaves normal paths alone*, *raises the alert when the canary key is used as a Bearer token*.

**Common mistakes.**
- **Logging every scanner hit.** That fills the database and buries the signal. The example logs at most 3 hits per IP per hour and 500 a day overall. A canary key hit is always logged.
- Storing raw IPs, or a plain SHA-256 of them (all IPv4 addresses can be hashed in minutes). Use an HMAC with a secret key (`IP_HASH_KEY`).
- Returning a special page or status for decoys. It tells the scanner it found something.
- Planting a canary key that works somewhere. It must be valid-looking and useless.
- No alert. Send the audit rows with `honeypot.hit` and `kind: canary_key` to a channel someone reads ([chapter 13](13-monitoring-and-incidents.md)). Free services such as Canarytokens can do the same for documents, DNS names and cloud keys.

## 4. Global Privacy Control

**What goes wrong.** A visitor's browser sends a legally recognised opt-out signal and your site ignores it, sets analytics and marketing cookies, and shares data with ad partners anyway.

**What GPC is.** Browsers and extensions with the setting on send `Sec-GPC: 1` on every request (and expose `navigator.globalPrivacyControl`). Around a dozen US states treat it as a valid opt-out of sale, sharing and targeted advertising for businesses above their thresholds, including California, Colorado, Connecticut and Texas, with more laws taking effect. California's 2022 settlement with Sephora was the first enforcement action that cited ignoring GPC. GDPR doesn't name GPC, but honouring it is consistent with consent rules and costs nothing. Laws and thresholds change: **check current statutes and regulator guidance** for the states you sell into.

**The fix.** Treat `Sec-GPC: 1` as "no optional cookies, no sale or sharing, no targeted ads", server side, before anything is set.

**In the code.** [`src/gpc.ts`](../examples/worker/src/gpc.ts). The example Worker sets no analytics cookies, so it shows the pattern: every HTML response goes through `applyPrivacySignals(req, res)`. With GPC on, only cookies in `NECESSARY_COOKIES` (the session cookie) survive, and the response says so with `X-Privacy: gpc-honored`. `Vary: Sec-GPC` is set on both versions, with and without the signal: a cache that stored the cookie-setting version without `Vary` would serve it to GPC users.

```ts
if (gpcOptOut(req)) { /* don't load the ad pixel, don't send the conversion event, don't set _analytics */ }
```

Tests: *drops optional cookies and says so when Sec-GPC: 1 is sent*, *changes nothing without the signal*, *is applied to the Worker's HTML pages*.

**Common mistakes.** Honouring GPC only in the cookie banner's JavaScript (server-set cookies and server-side tracking still fire). Treating GPC as covering only cookies (it also covers server-to-server data sharing). Forgetting `Vary`, so a cache serves the tracking version to opted-out visitors. Not mentioning it in the privacy policy ([chapter 17](17-privacy-policy-and-terms.md)).

## 5. CSP violation reports

**What goes wrong.** An enforced Content-Security-Policy ([chapter 05](05-csrf-and-headers.md)) blocks an injected script, and nobody knows an attack was tried. Or a deploy adds a script the policy blocks, and the only signal is a broken page for users.

**The fix.** Ask browsers to report violations to an endpoint you own. Use `report-to` with the `Reporting-Endpoints` header. The older `report-uri` is deprecated; adding it widens coverage to browsers without the Reporting API, at the cost of a deprecated directive (scanners such as ZAP flag it). The example ships `report-to` only; the endpoint still accepts the old `application/csp-report` format.

```
Content-Security-Policy: default-src 'none'; ...; report-to csp-endpoint
Reporting-Endpoints: csp-endpoint="https://app.example.com/csp-report"
```

The endpoint is public and unauthenticated by design, so build it to be boring to abuse:
- 8 KB body limit, checked while reading (413 above it), at most 10 reports per request.
- Store only trimmed fields: directive, the blocked URL's **origin**, the document's **path**. No query strings (they carry tokens and emails), no IPs, no user agents.
- A daily cap on stored rows, enforced in the same statement as the insert. The response is the same whether stored or capped.

**In the code.** [`src/csp-report.ts`](../examples/worker/src/csp-report.ts) handles `POST /csp-report` for `application/csp-report` and `application/reports+json`. `withCspReporting` in [`src/headers.ts`](../examples/worker/src/headers.ts) adds the reporting directives to HTML responses. Tests: *stores a legacy report trimmed*, *accepts the Reporting API format*, *rejects oversized bodies with 413*, *enforces the daily cap*.

**Common mistakes.** Storing the raw report (full URLs with query strings). No cap. Using a third-party reporting service without listing it as a processor. Rolling out a new policy enforced on day one: ship it as `Content-Security-Policy-Report-Only` first, read a week of reports, then enforce. Browser extensions cause a lot of noise; group by directive and blocked origin and look for new ones.

## 6. Device Bound Session Credentials (DBSC)

**What goes wrong.** Infostealer malware copies session cookies from a laptop. The attacker imports them into their own browser and is signed in, past passwords and 2FA. Short sessions help a little; the cookie still works until it expires.

**The fix.** DBSC binds a session to a private key that lives in the device's secure hardware (on Windows, the TPM) and can't be exported. The server issues a **short-lived** cookie (minutes). Before it expires, the browser calls your refresh endpoint and proves it still holds the key; only then does it get a new cookie. A stolen cookie stops working within minutes, and the thief can't refresh it without the hardware key.

**How it fits an existing login.** It is additive:
1. On sign-in, set your normal session as today, and add a `Secure-Session-Registration` response header that points to a registration endpoint and lists the accepted algorithms.
2. The browser creates a key pair and posts a signed proof with the public key. You store the public key with the session and return a session config: which cookie is bound, and the refresh URL.
3. When the short cookie expires, the browser calls the refresh URL with a signed challenge. You verify it against the stored public key and set a new short cookie.

Browsers without DBSC, or devices without secure key storage, fall back to normal cookies, so nothing breaks. Chrome made DBSC available on Windows in 2026 (Chrome 146), with macOS announced as coming next. **Check current browser support and the current header names** in the specification before building it; the protocol was still evolving.

**Common mistakes.** Making DBSC the only session check instead of a layer on top of server-side sessions with timeouts ([chapter 04](04-sessions-and-login.md)). Refresh endpoints without rate limits. Long-lived bound cookies (the whole point is minutes). Forgetting "sign out everywhere" must also drop the stored public keys.

## 7. Passkeys (WebAuthn)

**What goes wrong.** Passwords get reused and phished. SMS and TOTP codes can be phished in real time by a proxy page.

**The fix.** Passkeys: a key pair per site, stored in the platform authenticator or a password manager. The browser only signs for the real origin, so a look-alike domain gets nothing. Use them as the primary sign-in, or as the second factor that unlocks admin actions ([chapter 21](21-advanced-platforms.md), item 2).

Don't write the WebAuthn verification yourself. Use a maintained library: **SimpleWebAuthn** (TypeScript, server and browser), **py_webauthn** (Python), **webauthn-rs** (Rust), or your auth provider's built-in passkey support. Store the credential ID, public key, sign count and transports per user.

**Common mistakes.**
- **Linking accounts on an unverified email.** If a sign-in method (passkey, OAuth) reports an email you haven't verified yourself, don't attach it to an existing account with that email. That is how account takeovers through "sign in with X" happen. Require the user to be signed in to the existing account, or to verify the email, before linking.
- Setting `userVerification: "discouraged"` for admin accounts. Require it.
- No recovery path except email (then email is the weakest link). Let users register two passkeys, and protect recovery with the same care as login.
- A wrong `rpID` or expected origin, then "fixing" it by loosening the check.

## 8. Extra headers worth adding

| Header | Value | What it stops |
|---|---|---|
| `Cross-Origin-Opener-Policy` | `same-origin` | Other sites keeping a handle on your window (cross-window attacks, some XS-Leaks). Use `same-origin-allow-popups` if you rely on OAuth or payment popups |
| `Cross-Origin-Resource-Policy` | `same-site` (or `same-origin`, as the example Worker uses) | Other sites embedding your responses as images or scripts to read side channels |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | A compromised script, or an embedded frame, using powerful browser features you never use |
| `Content-Security-Policy` with `require-trusted-types-for 'script'` | Report-only first | DOM XSS: string assignments to `innerHTML`, `eval` and similar sinks are rejected unless they go through a Trusted Types policy |

**Trusted Types, carefully.** Turn it on as `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'; report-to csp-endpoint` and read the reports from section 5. Each report is a place where your code or a library writes HTML from a string. Fix them or route them through one reviewed policy (for example one that runs DOMPurify), then enforce. Enforcing first breaks pages. Browser support differs, so it is a layer, not the only XSS defence.

**Common mistakes.** Copying `COOP: same-origin` onto a page that relies on a popup flow and breaking checkout. Setting headers only on the HTML page and not on API responses. Adding `Cross-Origin-Embedder-Policy: require-corp` without a reason (it breaks third-party images and embeds; you only need it for cross-origin isolation features).

## Checklist
- [ ] Sensitive per-user fields encrypted with per-user keys; KEK only in the secret store
- [ ] Erasure deletes rows and shreds the key; shredding recorded in the audit log
- [ ] Backup and Time Travel retention written down; erasure timeline stated in the privacy policy
- [ ] Audit log hash-chained; `verifyAuditChain` scheduled with an alert; head hash anchored outside the app daily
- [ ] Decoy paths and a canary key in place; hits alert a person; logging capped; IPs stored as keyed hashes
- [ ] `Sec-GPC: 1` honoured server side: no optional cookies, no sale/sharing, `Vary: Sec-GPC`; policy updated
- [ ] CSP reports collected with size limit, trimming and a daily cap; new policies start in report-only
- [ ] DBSC evaluated for long admin sessions (check current browser support)
- [ ] Passkeys via a maintained library; no account linking on unverified email
- [ ] COOP, CORP and Permissions-Policy set; Trusted Types in report-only, then enforced

## Further reading
GDPR Art. 17 (EUR-Lex) and your data protection authority's guidance on erasure and backups · NIST SP 800-38D (GCM) and SP 800-38F (key wrapping) · Crosby and Wallach, *Efficient Data Structures for Tamper-Evident Logging* · Thinkst Canarytokens · globalprivacycontrol.org and the GPC specification; California, Colorado, Connecticut and Texas privacy regulator pages · W3C CSP Level 3 and Reporting API · the DBSC specification (W3C WebAppSec) and Chrome's developer blog · W3C WebAuthn Level 3, passkeys.dev, SimpleWebAuthn docs · OWASP HTTP Headers Cheat Sheet, MDN on COOP, CORP, Permissions-Policy and Trusted Types.

---

[← Advanced Supabase, Vercel, Cloudflare](21-advanced-platforms.md) · [Contents](../README.md#contents) · [AI agents and MCP →](23-ai-agents-and-mcp.md)
