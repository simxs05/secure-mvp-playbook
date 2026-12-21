# Threat model: consumer social

An app where the public signs up, builds a profile, posts text and images, follows or messages other users, and sometimes shares location. Anyone can create an account, so the attacker is usually a user. Some users will be minors whatever your terms say.

## What's different about it

- **Assets:** private messages, photos (and the metadata in them), location, the social graph, the accounts themselves (an aged account with followers is worth money), and users' physical safety.
- **Actors:** ordinary users, harassers and stalkers, spammers and bot farms, scrapers, people selling accounts, adults targeting minors, and a user's ex who knows their security answers.
- **Trust boundaries:** user ↔ user (posts, messages, mentions). Uploads → your storage → other users' browsers. Your app → email and SMS for recovery. Public pages → scrapers.

## Extra threats

| STRIDE | Threat | Concrete scenario | Control | Where in this repo |
|---|---|---|---|---|
| S | Account recovery takeover | The attacker SIM-swaps the victim, resets the password by SMS, and changes the email before the victim notices. | Passkeys, recovery by email link rather than SMS alone, a notice to the old email and phone on any change, a cooling-off period before a new recovery method can be used. Same answer whether or not the account exists. | Single-use hashed links and enumeration-safe answers: [04](../04-sessions-and-login.md), [07](../07-forms-and-abuse.md); passkeys in [22 §7](../22-advanced-techniques.md). Change notices and cooling-off: not in this repo. |
| D | Spam and fake accounts | Bots create 50,000 accounts and send links in DMs. | Bot check on signup, rate limits per IP, per device and per account age, new accounts can't message strangers or post links at first, report and block that feed a review queue. | [`turnstile.ts`](../../examples/worker/src/turnstile.ts), [`rate-limit.ts`](../../examples/worker/src/rate-limit.ts), [07](../07-forms-and-abuse.md). Account-age limits and a review queue: not in this repo. |
| T | Malicious uploads | A user uploads an SVG with a script, or an HTML file renamed `.jpg`, and it runs on your domain when someone views it. | Check type by magic bytes, re-encode images, random names, private storage, serve from a separate origin with `nosniff` and `Content-Disposition`. | [19 File uploads](../19-more-attack-surfaces.md#file-uploads), checklist only. Upload code: not in this repo. |
| I | Location leaks | A photo's EXIF data holds GPS coordinates of the user's home. Or "3 km away" shown from many places lets someone triangulate a user. | Strip EXIF on upload, round and jitter stored location, show only coarse distance, location off by default. | EXIF stripping in [19 File uploads](../19-more-attack-surfaces.md#file-uploads); data minimisation in [10](../10-privacy-and-gdpr.md). Location fuzzing: not in this repo. |
| E | Blocking that doesn't block | A blocked user still sees posts through search, an old link, a group thread or the public API. | Enforce blocks in the database query for every read path (a policy or a shared filter), not in the UI. Test each path with a blocked pair. | RLS as the place to enforce it: [15](../15-supabase.md). Block tables and tests: not in this repo. |
| I | Minors and age assurance | A 12-year-old signs up, and adults can message them. Under the UK Online Safety Act, the EU DSA and US COPPA, that is a legal problem, not only a moderation one. | Ask age at signup, stricter defaults for under-18s (no DMs from strangers, private profile, no location), age assurance where the law requires it, and a way to report. | Not in this repo. Get legal advice for the markets you launch in. |
| I | Scraping and enumeration | Sequential user IDs let someone download every profile, email and phone number. | Random IDs, no email or phone in public responses, rate limits on profile and search reads, the same response for "exists" and "doesn't exist" where it matters. | Enumeration-safe responses: [04](../04-sessions-and-login.md), [07](../07-forms-and-abuse.md); rate limits: [`rate-limit.ts`](../../examples/worker/src/rate-limit.ts) |
| R | Harassment without evidence | A victim reports abuse in DMs, the harasser deletes the messages, and moderators have nothing to act on. | Keep reported content (and a short window of context) in a moderation store when a report is filed, log moderator actions. | Audit log for moderator actions: [`audit-log.ts`](../../examples/worker/src/audit-log.ts). Moderation store: not in this repo. |

## Checklist

- [ ] Recovery can't be completed by SMS alone; changes notify the old address and number
- [ ] Bot check and rate limits on signup, posting and messaging; new accounts are limited
- [ ] Uploads checked by magic bytes, re-encoded, EXIF stripped, served from another origin
- [ ] Location coarse by default and off by default
- [ ] Blocks enforced in every read path, with tests
- [ ] Age at signup, safe defaults for minors, legal check per market
- [ ] No sequential IDs; no contact details in public responses
- [ ] Reported content preserved; moderator actions logged

---

[← Threat models](README.md) · [Threat model](../threat-model.md) · [Contents](../../README.md#contents)
