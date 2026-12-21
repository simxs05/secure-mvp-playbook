# Offboarding checklist

Copy once per person leaving. Target: parts A and B within one hour. Runbook: [chapter 28, runbook 2](../docs/28-team-secrets-and-access.md#runbook-2-offboarding-within-the-hour). Start from the [access register](access-register.md) "who has access" column.

- Person: ______ Type: employee / contractor / agency  Decision time: ______ Done by: ______

## A. First 15 minutes: cut access
- [ ] Workspace / Microsoft 365 suspended, all sessions signed out, OAuth grants revoked
- [ ] Password manager user removed (company items in their private vault transferred first)
- [ ] GitHub org removed; their tokens, SSH keys, deploy keys revoked
- [ ] Cloudflare, Vercel, Supabase, registrar, DNS, email provider, payments, analytics: removed, tokens deleted
- [ ] Secret manager user and their machine tokens revoked
- [ ] Team chat deactivated; shared inbox access and forwarding rules checked

## B. Next 45 minutes: rotate what they could read
- [ ] Shared-account passwords changed, TOTP seeds / passkeys re-enrolled
- [ ] Production API keys, webhook secrets, DB passwords rotated (two-key overlap)
- [ ] Encrypted-env private key replaced and files re-encrypted, if they had it
- [ ] Their hardware keys removed from every account
- [ ] Break-glass holder replaced and codes resealed, if applicable

## C. Same day
- [ ] Devices and keys returned; managed devices wiped
- [ ] Ownership of docs, repos, domains, billing transferred
- [ ] Audit logs checked for exports, new tokens, new members, DNS changes
- [ ] Access register updated with dates

## D. Within a week
- [ ] Remaining rotations have an owner and date
- [ ] Contractor confirms deletion of local copies (`.env`, `.env.keys`, dumps)
