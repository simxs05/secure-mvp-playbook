# 06 · Secrets and API keys


- Secrets live only in the platform's secret store or CI secrets. Never in git, never in the browser, never pasted into chat or tickets. Add a pre-commit secret scan.
- **One key per job.** A send-only email key for transactional mail; a separate full-access key only where truly needed.
- Scoped, **expiring** deploy tokens limited to one account and the permissions the deploy needs.
- If the app stores customers' own API keys, encrypt them at rest with a key that exists only inside the server runtime. A database leak alone then exposes nothing usable.
- Rotate on a schedule, and immediately when someone leaves or a key may have leaked.

---

[← CSRF and security headers](05-csrf-and-headers.md) · [Contents](../README.md#contents) · [Forms and abuse →](07-forms-and-abuse.md)
