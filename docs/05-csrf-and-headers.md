# 05 · CSRF and security headers

## What goes wrong

- **CSRF:** an admin is signed in. They open a malicious page in another tab. That page submits a hidden form to `/api/admin/export` and the browser attaches the admin's cookie. Without protection, the request succeeds.
- **XSS amplification:** one unescaped field lets an attacker run script on your origin. Without a Content-Security-Policy, that script can load more script from anywhere and send data anywhere.
- **Clickjacking:** your admin page is framed invisibly on another site and the user is tricked into clicking "delete".

## The decisions

### CSRF in layers

No single control is perfect across all browsers, so the example uses three, plus a rule:

1. **Fetch Metadata.** Modern browsers send `Sec-Fetch-Site`. Anything other than `same-origin` (or `none` for direct navigation) is rejected for state-changing requests.
2. **Origin fallback.** If `Sec-Fetch-Site` is missing (older browsers, some clients), the `Origin` header must equal your app origin.
3. **Synchronizer token.** Each session has its own random CSRF token, returned once at login and sent back in an `X-CSRF-Token` header. It is compared in constant time.
4. **No state changes on GET.** Ever. Confirmation links are the one deliberate exception, and they only flip a single-use token.

`SameSite=Strict` on the session cookie is a fourth, independent layer.

### Content-Security-Policy

For the API: `default-src 'none'` (it serves JSON, not pages). For the site:

```
default-src 'self'; script-src 'self' https://challenges.cloudflare.com;
frame-src https://challenges.cloudflare.com; object-src 'none';
base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- List exact hosts, never wildcards like `https:`.
- Self-host scripts and fonts so the list stays short.
- Ship it as `Content-Security-Policy-Report-Only` for a week, fix what breaks, then enforce.
- `frame-ancestors` only works as a header, not in a `<meta>` tag.

### The rest of the headers

| Header | Value | Stops |
|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` (see warning below) | Downgrade to HTTP |
| `X-Content-Type-Options` | `nosniff` | MIME confusion |
| `X-Frame-Options` | `DENY` | Clickjacking in old browsers |
| `Referrer-Policy` | `strict-origin-when-cross-origin` (site), `no-referrer` (API) | Leaking tokens in URLs |
| `Permissions-Policy` | disable camera, mic, geolocation | Abuse of powerful APIs |
| `Cache-Control` | `no-store` on private responses | Data in shared caches |

> **HSTS preload is hard to undo.** `includeSubDomains; preload` forces HTTPS on every subdomain, for every browser, for a long time. If any subdomain still serves plain HTTP (an email click-tracking domain, a legacy host), it breaks. Start with `max-age=300` without `preload`, raise it over a few weeks once every subdomain is on HTTPS, and only then submit to hstspreload.org.

## In this repo

- [`src/csrf.ts`](../examples/worker/src/csrf.ts) and [`src/headers.ts`](../examples/worker/src/headers.ts).
- [`templates/_headers`](../templates/_headers): ready-to-use headers for static pages.
- Tests: *blocks cross-site requests even with a token*, *falls back to Origin when Fetch Metadata is missing*, *blocks a wrong token*, *requires a session and a valid CSRF token for state-changing actions*, *sends security headers on every response*.

## Common mistakes

- Storing the CSRF token only in a cookie (the browser sends it automatically, which defeats the point).
- `unsafe-inline` in `script-src` "temporarily".
- Setting headers on HTML but forgetting the API and error responses. In the example, every response, including 404 and 500, goes through the same `json()` helper with the headers attached.

## Checklist

- [ ] Fetch Metadata + Origin + per-session token on every state change
- [ ] No state changes on GET
- [ ] CSP enforced, exact hosts only, no `unsafe-inline` scripts
- [ ] HSTS, nosniff, frame protection, referrer policy, permissions policy
- [ ] Headers on every response, including errors

---

[← Sessions and login](04-sessions-and-login.md) · [Contents](../README.md#contents) · [Secrets and API keys →](06-secrets-and-keys.md)
