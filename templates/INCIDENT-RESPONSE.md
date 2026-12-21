# Incident response (one page)

**Owner:** _name_ · **Backup:** _name_ · **Last drill:** _date_

## 1. Contain (first 15 minutes)
- [ ] Lock all admin accounts and kill every session.
- [ ] Pause outbound sending and scheduled jobs.
- [ ] Rotate the affected keys (email provider, hosting, database, webhooks).
- [ ] Turn on "under attack" / stricter bot rules at the edge if traffic is involved.

## 2. Assess (first 2 hours)
- [ ] What happened, since when, which data, how many people? Use the audit log.
- [ ] Preserve logs and a database snapshot before changing anything else.

## 3. Notify
- [ ] Personal data breach with risk to people: notify the data protection authority **within 72 hours** (GDPR Art. 33).
- [ ] High risk to people: tell the affected people directly (Art. 34).
- [ ] Tell the client/owner in plain language: what, impact, what we did, what's next.

## 4. Recover and learn
- [ ] Restore from a known-good backup if needed; verify integrity.
- [ ] Write a short post-mortem: cause, fix, the one change that prevents it next time.

## Alerts from the example Worker and the first action
| Alert | First action |
|---|---|
| `canary_key` | Treat as a breach: find where the decoy key was planted, rotate every secret stored there, start step 1. |
| `honeypot` | Usually a scanner. Check the audit log for the same keyed IP hash on real routes. |
| `audit_chain_broken` | Snapshot the database, compare with the last anchored hash, find who had database access. |
| `error_spike` | Check the last deploy; roll back if it lines up. |
| `cost_cap` | Look for abuse of the paid feature; raise the cap only if the traffic is real. |
