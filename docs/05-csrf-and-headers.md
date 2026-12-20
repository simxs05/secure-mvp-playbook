# 05 · CSRF and security headers

Code: [`csrf.ts`](../examples/worker/src/csrf.ts), headers file: [`templates/_headers`](../templates/_headers).

**CSRF, in layers**

1. A synchronizer token on every state-changing request, sent in a header or form field, never only in a cookie.
2. Reject cross-site requests with `Sec-Fetch-Site`, and check `Origin` as a fallback.
3. `SameSite=Strict` on the session cookie as defence in depth.
4. Never change state on `GET`.

**Headers**

- `Content-Security-Policy`: `default-src 'self'`, only the exact hosts you use, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`. Ship it as `Content-Security-Policy-Report-Only` for a week, then enforce. Self-host scripts and fonts so the policy can stay strict.
- `Strict-Transport-Security` with a long `max-age`, plus a permanent HTTP to HTTPS redirect.
- `X-Content-Type-Options: nosniff`, a strict `Referrer-Policy`, a `Permissions-Policy` that disables what you don't use.
- `Cache-Control: no-store` on private API responses.

---

[← Sessions and login](04-sessions-and-login.md) · [Contents](../README.md#contents) · [Secrets and API keys →](06-secrets-and-keys.md)
