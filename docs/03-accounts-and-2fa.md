# 03 · Accounts and 2FA

A compromised provider account is a likelier attack than a bug in your code.

- 2FA on hosting, DNS/registrar, email provider, GitHub, Slack, and the founder's own mailbox (login codes land there).
- Recovery codes in a password manager.
- Require 2FA for every member of the GitHub organization.
- Pin the hosting account ID in the deploy config, so a deploy under the wrong login fails instead of shipping to the wrong place.

---

[← Scope and stack](02-scope-and-stack.md) · [Contents](../README.md#contents) · [Sessions and login →](04-sessions-and-login.md)
