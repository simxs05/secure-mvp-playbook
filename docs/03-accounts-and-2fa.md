# 03 · Accounts and 2FA

## What goes wrong

The most likely way into a small product is not through its code. It is through one of the accounts around it:

- An attacker phishes the founder's email, uses "forgot password" on the hosting provider, and now controls DNS, deployments and the database.
- A former contractor still has access to the GitHub organization and the email provider.
- A deploy runs under the wrong account (personal instead of company) and ships production code to a place nobody monitors.

## The decisions

### 2FA on every account in the chain

The chain is: **email inbox → domain registrar/DNS → hosting → email provider → code host → team chat**. Whoever controls an earlier link can usually reset the later ones, so the inbox matters most: it receives every password reset and every magic link.

- Use an authenticator app or passkeys, not SMS, where the provider allows it.
- Require 2FA for every member of the code-host organization.
- Store recovery codes in a password manager, not in a notes file next to the passwords.

### Offboarding is a security event

When someone leaves: remove them from every account, rotate any shared secret they could have seen, and check the audit logs of the email provider and hosting for the last weeks. Keep a written list of accounts so this takes minutes, not a day.

### Pin the deploy target

Put the hosting account ID in the deploy configuration. If someone deploys while logged into a different account, the deploy fails instead of quietly succeeding in the wrong place.

## In this repo

- [`checklists/launch-checklist.md`](../checklists/launch-checklist.md): the account section is the first block on purpose.
- [`templates/INCIDENT-RESPONSE.md`](../templates/INCIDENT-RESPONSE.md): step one of containment is locking accounts and killing sessions.

## Common mistakes

- 2FA on hosting but not on the inbox that can reset it.
- One shared login for the email provider used by the whole team.
- Recovery codes saved in the same password manager vault that the 2FA protects, with no offline copy.

## Checklist

- [ ] 2FA on inbox, registrar/DNS, hosting, email provider, code host, chat
- [ ] Organization-wide 2FA enforced on the code host
- [ ] Written list of accounts and who has access
- [ ] Offboarding steps written down, including secret rotation
- [ ] Deploy target account pinned in configuration

See also: [chapter 28](28-team-secrets-and-access.md) for sharing 2FA in a team, offboarding within the hour, break-glass and handover.

---

[← Scope and stack](02-scope-and-stack.md) · [Contents](../README.md#contents) · [Sessions and login →](04-sessions-and-login.md)
