# 04 · Sessions and login

Based on the OWASP Session Management and Authentication cheat sheets. Code: [`session.ts`](../examples/worker/src/session.ts).

- Opaque, random session IDs (256 bits here), stored **hashed** on the server, never in URLs or logs. No long-lived JWTs for admin sessions.
- Cookie: `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, no `Domain`.
- New session ID on login and on privilege change (prevents session fixation).
- Idle timeout ~30 min, absolute timeout ~8 h, enforced on the server.
- "Active sessions" list with **sign out everywhere**. Password reset and lockout kill every session.
- Re-confirm identity before dangerous actions: export all contacts, bulk delete, add an admin, send to the full list.
- Passwords: a slow KDF with a per-user salt and the work factor stored next to the hash, so it can be raised later. Or skip passwords: single-use magic links with a short expiry.

---

[← Accounts and 2FA](03-accounts-and-2fa.md) · [Contents](../README.md#contents) · [CSRF and security headers →](05-csrf-and-headers.md)
