# 18 · Domains, DNS and email

Your domain is the root of trust for everything else: whoever controls DNS can issue certificates, receive your password-reset emails and send mail as you. And for any product that emails people, deliverability *is* a security property: spoofed mail and a burned domain look the same to your users.

## What goes wrong

- A deleted Vercel or Pages project leaves a `CNAME` pointing at it. Someone else claims that name on the platform and now serves content on **your** subdomain (subdomain takeover).
- Anyone can send email "from" your domain because DMARC is missing or set to `p=none` forever.
- Newsletter and transactional mail share one domain; a spam complaint spike on the newsletter sinks your password-reset emails too.
- Since February 2024, Gmail and Yahoo reject or junk bulk mail that doesn't meet their sender requirements.

## The decisions

### Registrar and DNS
- **2FA and registrar lock** (transfer lock) on the domain. Turn on **DNSSEC** if your DNS provider supports it, so answers can't be forged.
- **CAA records** (RFC 8659) list the certificate authorities allowed to issue for your domain: `0 issue "letsencrypt.org"` plus any your host uses. Everyone else is refused.
- **Dangling record audit** every time you delete a project or service: remove its `CNAME`/`A` record *first*. Keep the DNS zone in a file or a list you review.

### Email authentication
- **SPF** lists who may send for the domain. Keep it under the 10-DNS-lookup limit; end with `~all` or `-all`.
- **DKIM** signs every message; use 2048-bit keys from your provider and rotate when they recommend it.
- **DMARC** (RFC 7489) tells receivers what to do when SPF/DKIM fail and sends you reports. Ramp it: `p=none` with `rua` reports for a couple of weeks, fix every legitimate sender, then `p=quarantine`, then `p=reject`. Domains that send no mail at all: SPF `v=spf1 -all` and DMARC `p=reject`.
- **Separate subdomains by stream:** e.g. `mail.example.com` for the newsletter and `notify.example.com` for login links and receipts, so one stream's reputation can't take down the other.
- **MTA-STS and TLS-RPT** make inbound mail to your domain require TLS and report failures.

### Bulk-sender rules (Gmail and Yahoo, 2024)
For anyone sending more than about 5,000 messages a day to Gmail (and good practice for everyone): SPF **and** DKIM **and** DMARC, a `From:` domain aligned with them, **one-click unsubscribe** with the `List-Unsubscribe` and `List-Unsubscribe-Post` headers (RFC 8058) honoured within two days, and a spam-complaint rate kept under 0.3% (aim for under 0.1%).

### Before you send a lot
- **Warm up.** A new domain has no reputation. Google says to [increase volume slowly](https://support.google.com/a/answer/81126), starting with the people who open your mail most. Never send your whole list on day one.
- **Watch two numbers daily while you grow:** bounces and spam complaints. Stop the send when either jumps, then find out why. [Google Postmaster Tools](https://support.google.com/a/answer/14668346) shows Gmail's view.
- **Never email an address that hard-bounced or complained.** The example Worker keeps such addresses suppressed ([chapter 08](08-webhooks.md)).
- **Send in batches from a queue** at your provider's rate limit ([chapter 31](31-scaling-and-load-testing.md#3-background-jobs)), with login emails in their own faster queue.

### Publish a security contact
Serve [`/.well-known/security.txt`](../templates/security.txt) (RFC 9116) with a `Contact:` and an `Expires:` date, so a researcher who finds a hole knows where to send it.

## Checklist

- [ ] Registrar 2FA and transfer lock; DNSSEC on
- [ ] CAA records for the CAs you use
- [ ] Dangling-record check whenever a project or service is deleted
- [ ] SPF within 10 lookups, DKIM 2048-bit, DMARC ramped to `reject`
- [ ] Non-sending domains locked down (`-all`, `p=reject`)
- [ ] Separate sending subdomains for marketing and transactional mail
- [ ] One-click unsubscribe headers; complaint rate monitored
- [ ] New domain warmed up slowly; bounced and complaining addresses never mailed again
- [ ] `security.txt` published with a valid `Expires`

## Sources
RFC 7208 (SPF) · RFC 6376 (DKIM) · RFC 7489 (DMARC) · RFC 8058 (one-click unsubscribe) · RFC 8461 (MTA-STS) · RFC 8659 (CAA) · RFC 9116 (security.txt) · Google "Email sender guidelines" · Yahoo "Sender best practices"

---

[← Privacy policy and terms](17-privacy-policy-and-terms.md) · [Contents](../README.md#contents) · [More attack surfaces →](19-more-attack-surfaces.md)
