# 01 · Principles

Small teams lose more to boring failures than to clever attacks: a leaked API key, an account without 2FA, a signup form that turns into a spam cannon, a deploy with no way back. The goal is an MVP that is secure **by default**, on mostly free infrastructure.

- **Secure defaults beat later fixes.** Retrofitting auth, secrets and logging costs far more after launch.
- **Least privilege everywhere.** Every key, token and account gets only what it needs, with an expiry.
- **Every risky action is reversible.** Backups you have restored, deploys you can roll back, migrations you have tested.
- **Write the privacy policy from the backend.** The legal page must describe what the code really does.
- **Boring is a feature.** Fewer moving parts means fewer things to secure.

---

[Contents](../README.md#contents) · [Scope and stack →](02-scope-and-stack.md)
