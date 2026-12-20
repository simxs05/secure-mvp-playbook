# 19 · More attack surfaces

The features that tend to appear in an MVP's second month, and the one or two rules for each that prevent most incidents. Each section links to its OWASP cheat sheet or standard.

## Passwords, passkeys and social login

- **Passwords (NIST SP 800-63B):** length over complexity (at least 8, allow 64+), check new passwords against known-breached lists (e.g. the Have I Been Pwned range API, which uses k-anonymity so you never send the full hash), **no forced periodic rotation**, no security questions. Store with **Argon2id** (or scrypt/bcrypt) with OWASP's recommended parameters, never plain SHA.
- **Passkeys (WebAuthn)** remove passwords and phishing in one step. Offer them as soon as your auth provider supports them.
- **MFA** for every admin and staff account, at minimum TOTP.
- **OAuth / social login (RFC 9700, OAuth 2.0 Security BCP):** use the authorization code flow with **PKCE**, validate `state` (and `nonce` for OpenID Connect), register **exact** redirect URIs (no wildcards), and **never link an existing account to a social login based on an unverified email address**: that's an account takeover.

## File uploads

Treat every upload as hostile (OWASP File Upload Cheat Sheet):

- Size limit enforced on the server, and an allow-list of types checked by **magic bytes**, not by the extension or the browser's `Content-Type`.
- Rename to a random ID; never use the user's filename in a path.
- Store in private object storage; serve through short-lived signed URLs from a **separate origin**, with `Content-Disposition: attachment` for anything that isn't a known-safe image, and `X-Content-Type-Options: nosniff`. An uploaded HTML or SVG served from your main origin is stored XSS.
- Strip EXIF metadata from images (location data).
- Scan for malware if users share files with each other.

## Fetching URLs on the server (SSRF)

Link previews, "import from URL", outbound webhooks and AI browsing tools all make your server fetch a URL the user chose. Without care, that URL is `http://169.254.169.254/` (cloud metadata with credentials), `http://localhost:5432` or an internal admin panel (OWASP SSRF Prevention Cheat Sheet; OWASP Top 10 A10:2021).

- Allow only `https:` (and `http:` if you must).
- **Resolve the hostname and reject** private, loopback, link-local and metadata ranges (`10/8`, `172.16/12`, `192.168/16`, `127/8`, `169.254/16`, `::1`, `fc00::/7`, `fe80::/10`) *before* connecting, and connect to the IP you checked (no second DNS lookup).
- Don't follow redirects, or re-check every hop.
- Limit response size and time. Never return the raw response or error to the user.

## Payments

- Use hosted payment pages or embedded fields (e.g. Stripe Checkout or Elements) so card data never touches your servers. That keeps you in the smallest PCI DSS scope (SAQ A).
- **Never trust prices from the client.** Create the payment on the server from your own price IDs.
- Fulfil orders from **verified webhooks** (signature checked on the raw body, idempotent by event ID: chapter 08), not from the browser's redirect back.
- Use idempotency keys when creating charges, so a retry never double-charges.

## Account deletion and data export (GDPR Arts. 15, 17, 20)

Build them before launch; they're harder to add later and requests have a one-month deadline.

- **Export:** a machine-readable file (JSON) of the person's data, delivered to the verified account email.
- **Delete:** remove the account and personal data across every table and file store (database cascades, storage objects, the auth user, email provider contact), keep only what the law requires (invoices) or what protects the person (a hashed suppression entry), and let backups roll off within their stated retention.
- Log the request and its completion in the audit log, without the deleted data itself.

## Logs without personal data

Logs and error trackers are where secrets and personal data quietly pile up (OWASP Logging Cheat Sheet).

- Redact before logging: email addresses, `Authorization` and `Cookie` headers, and **query strings on auth routes** (magic links and confirmation tokens live there).
- Turn off request-body capture and "send default PII" options in error-tracking SDKs, or scrub them.
- Give logs a retention period like any other personal data.

## AI features (OWASP Top 10 for LLM Applications, 2025)

Building on chapter 09:

- **Prompt injection** comes from *content*, not just users: a web page, an email or a PDF the model reads can carry instructions. Never let fetched content trigger tools on its own.
- **Excessive agency:** no tool that spends money, deletes data or messages people without a human confirmation, and tool access scoped to the current user and tenant.
- **Improper output handling:** never put model output into HTML (`innerHTML`), SQL, shell commands or URLs without the same escaping you'd apply to user input.
- **Sensitive information disclosure:** keep secrets and other users' data out of prompts; check the provider's retention and training settings.
- **Unbounded consumption:** budgets per user and per day (chapter 02).

## Checklist

- [ ] Passwords per NIST 800-63B with Argon2id; MFA for staff; passkeys where possible
- [ ] OAuth with PKCE, `state`/`nonce`, exact redirect URIs, no linking on unverified email
- [ ] Uploads: size + magic-byte checks, random names, private storage, separate origin, EXIF stripped
- [ ] Server-side URL fetches blocked from private and metadata addresses
- [ ] Payments via hosted fields, server-side prices, webhook fulfilment, idempotency keys
- [ ] Export and delete flows working before launch
- [ ] Logs redact tokens, emails and auth headers; retention set
- [ ] AI: no autonomous dangerous tools; output escaped; per-user budgets

## Sources
NIST SP 800-63B · OWASP Cheat Sheets: Password Storage, Authentication, File Upload, SSRF Prevention, Logging · OWASP Top 10 (2021) A10 · RFC 9700 (OAuth 2.0 Security BCP) · RFC 7636 (PKCE) · W3C WebAuthn · PCI DSS v4.0 SAQ A · GDPR Arts. 15, 17, 20 · OWASP Top 10 for LLM Applications (2025)

---

[← Domains, DNS and email](18-domains-dns-and-email.md) · [Contents](../README.md#contents) · [Automation platforms →](20-automation-platforms.md)
