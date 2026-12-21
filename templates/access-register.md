# Access register

One row per account or secret ([chapter 28](../docs/28-team-secrets-and-access.md)). **Never put secret values here**: record where a secret lives and who can reach it. Keep it private.

2FA type values: `hardware key x2`, `passkey`, `TOTP in password manager`, `TOTP on one phone` (fix), `SMS` (fix), `SSO`, `n/a`.

## Accounts

| Account | Owner | Backup owner | Login identity | Stored in | 2FA type | Recovery location | Billing owner | Who has access | Last reviewed |
|---|---|---|---|---|---|---|---|---|---|
| Domain registrar | | | | | | | | | |
| Email domain admin | | | | | | | | | |
| Password manager admin | | | | | | | | | |
| Cloud root / owner | | | | | | | | | |
| GitHub org owner | | | | | | | | | |
| Hosting / database / email provider | | | | | | | | | |
| Shared inboxes | | | | | | | | | |

## Machine secrets

| Env var | Scope | Environment | Stored in | Owner | Expires | Last rotated | Next due | Who has access (people, CI, agents) |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

## Keys, break-glass, bus factor

- Hardware keys (holder, accounts, spare location): ______
- Break-glass holders: ______ / ______  Offline copy: ______  Last tested: ______
- Successor: ______  Bus-factor letter: ______
