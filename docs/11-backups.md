# 11 · Backups and recovery

## What goes wrong

- Backups run every night for a year. The day you need one, nobody has ever restored it, and the format, the key or the script no longer works.
- Backups and their encryption key live in the same account. When the account is compromised, both leak; when the account is suspended, both are gone.
- A migration corrupts data at 2pm; the last backup was at midnight; nobody knows what changed in between.

## The decisions

### What to back up

The database, uploaded files, and the configuration you would need to rebuild (DNS records, environment variable *names*, deploy config). Not secrets in plain text.

### Encrypt, then store away from production

Backups are encrypted before they leave the platform and stored in a separate account or provider. A private code repository with branch protection works for small databases; object storage in another account works for larger ones.

### The key lives in three places

1. The CI secret store, used only by the backup and restore job.
2. A personal encrypted note or password manager entry of the owner.
3. An offline paper copy, sealed, somewhere physical.

The rule: **the key never lives only next to the backups.** Losing one copy is survivable; losing all of them means the backups are noise.

### Restore drills

At least once a year (and after any change to the backup job), restore one backup into a fresh database using only copies 2 and 3 of the key, and run a few sanity queries. Write down how long it took. That number is your real recovery time.

### Point-in-time where available

Managed databases increasingly offer time-travel or point-in-time recovery for the last days. Know how to use it before you need it.

## In this repo

- [`scripts/restore-drill.sh`](../examples/worker/scripts/restore-drill.sh): exports the D1 database, restores it into a scratch local database, and checks row counts per table, the audit hash chain, today's migrations on top, and `/healthz`. It prints the elapsed time: your recovery time for that database. The source is local unless you pass both `--remote` and `--yes-read-production`, and production is only ever read.
- [Operations, runbook 5](operations.md#5-runbook-restore-drill): the exact commands, what a pass looks like, and what the drill does not prove (your off-site copy and its key).

## Common mistakes

- Backing up into the same account as production.
- Never rotating the backup key after someone with access leaves.
- No alert when a backup job fails.

## Checklist

- [ ] Scheduled, encrypted backups stored outside the production account
- [ ] Key in three places, one of them offline
- [ ] Restore drill done in the last 12 months, time recorded
- [ ] Backup failures alert someone

---

[← Privacy by design: GDPR in your code and data](10-privacy-and-gdpr.md) · [Contents](../README.md#contents) · [Shipping changes safely →](12-shipping-safely.md)
