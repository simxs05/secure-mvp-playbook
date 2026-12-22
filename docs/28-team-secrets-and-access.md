# 28 · Team secrets and access: sharing, handover, offboarding and AI agents

> **Independence.** This playbook has no financial relationship, affiliation, sponsorship or referral arrangement with any product or company named here. Nothing here is paid placement, and there are no affiliate or tracking links. Products are listed for illustration; prices and features change, so check the vendor's current documentation. Full statement: [DISCLOSURE.md](../DISCLOSURE.md).

[Chapter 03](03-accounts-and-2fa.md) says which accounts need 2FA. [Chapter 06](06-secrets-and-keys.md) says where secrets live in code. [Operations](operations.md) has the rotation runbooks for each secret. This chapter is the part in between: the people side. How a team of one to ten shares a password, hands an API key to a contractor, moves 2FA off one person's phone, removes someone in under an hour, hands a project to a client, survives the founder being unreachable, and lets an AI coding agent use secrets without ever seeing them.

> Prices, plans and features below were checked on **2026-12-22**. They change often. Every price links to the vendor's pricing page: check it before you decide ([AGENTS.md](../AGENTS.md) section 1).

## What goes wrong

Every example below is a documented incident. Notice how few of them involve clever exploits: most are a credential in the wrong place, a second factor that wasn't really separate, or access nobody removed.

- **One engineer's home computer exposed a password manager's customers (LastPass, 2022).** In August 2022 an attacker took source code and technical information from a developer account ([LastPass](https://blog.lastpass.com/posts/notice-of-recent-security-incident)). Using what it learned, it then targeted a senior DevOps engineer, one of four people holding the decryption keys, through vulnerable third-party media software on their home computer, captured their master password with a keylogger, and took encrypted customer vault backups plus a database of MFA seeds ([LastPass, March 2023](https://blog.lastpass.com/posts/2023/03/security-incident-update-recommended-actions), [SecurityWeek](https://www.securityweek.com/lastpass-says-devops-engineer-home-computer-hacked/)). Website URLs in the backups were not encrypted. Researchers later linked more than $35M in crypto thefts to cracked vaults ([KrebsOnSecurity](https://krebsonsecurity.com/2023/09/experts-fear-crooks-are-cracking-keys-stolen-in-lastpass-breach/)), and in March 2025 a US Secret Service seizure complaint linked a theft of about $150M to the breach ([KrebsOnSecurity](https://krebsonsecurity.com/2025/03/feds-link-150m-cyberheist-to-2022-lastpass-hacks/)); LastPass says it has not been shown conclusive evidence of a link. The UK ICO fined LastPass UK Ltd £1.2M in December 2025 for failing to implement sufficiently robust security measures ([ICO penalty notice](https://ico.org.uk/media2/xfbl1uaa/lastpass-uk-ltd-penalty-notice.pdf), [The Record](https://therecord.media/uk-fines-lastpass-over-1-million-data-breach)). Lessons: the people with the keys to everything are the target, their personal devices are in scope, and a long, unique master password is what protects a stolen vault.
- **A stolen session cookie skipped 2FA and exposed every customer's CI secrets (CircleCI, 2023).** Malware on an engineer's laptop stole an SSO session that had already passed 2FA. The attacker copied customer environment variables, tokens and keys, and CircleCI told every customer to rotate every secret ([CircleCI](https://circleci.com/blog/jan-4-2023-incident-report/)). Lesson: a secret stored in a third party is only as safe as that third party's laptops, so keep a list of where each secret is stored and be able to rotate all of them in an afternoon.
- **MFA fatigue, then admin credentials in a script (Uber, 2022).** An attacker with a contractor's likely purchased password sent repeated push requests until one was accepted, then posted in Uber's company-wide Slack ([Uber](https://www.uber.com/newsroom/security-update/)). Third-party analyses report that a PowerShell script on a network share held hardcoded admin credentials for the company's privileged access tool ([GitGuardian](https://blog.gitguardian.com/uber-breach-2022/)); Uber's own statement does not mention the script. Lessons: push approval without number matching is weak; a credential in a file on a share is a credential for everyone who can read the share.
- **Synced TOTP seeds turned one phished account into every code (Retool, 2023).** An SMS phishing message and a deepfake voice call got an employee's login and one MFA code. Because Google Authenticator was syncing the employee's TOTP seeds to their Google account, taking over that account exposed all of their codes; 27 cloud customers were affected ([Retool](https://retool.com/blog/mfa-isnt-mfa)). Lesson: know where your second factor's seeds live. A seed that syncs to the same account it protects is not a second factor.
- **A service account's password saved in a personal browser profile (Okta, 2023).** An Okta employee saved a service account's credentials to their personal Google profile in Chrome on a work laptop. Through it, the attacker read support files from 134 customers, some containing session tokens it used to hijack five customers' sessions ([Okta](https://sec.okta.com/articles/2023/11/unauthorized-access-oktas-support-case-management-system-root-cause)). 1Password was one of them; it says no user data was accessed ([1Password](https://1password.com/blog/okta-incident)). Lesson: shared or service credentials belong in the company password manager, never in a browser profile synced to a personal account.
- **Infostealer passwords and no MFA (Snowflake customers, 2024).** Mandiant reported that about 165 organisations were notified after an attacker used credentials stolen by infostealer malware, some dating to 2020, against accounts with no MFA and no network allow list ([Google Cloud / Mandiant](https://cloud.google.com/blog/topics/threat-intelligence/unc5537-snowflake-data-theft-extortion)). Lesson: passwords leak from laptops for years; MFA on every account, and rotation after anyone's device is infected.
- **Tokens that were never rotated (Internet Archive, 2024).** Press reports say an exposed GitLab token led to source code, and a Zendesk token that was not rotated despite warnings gave access to over 800,000 support tickets ([BleepingComputer](https://www.bleepingcomputer.com/news/security/internet-archive-breached-again-through-exposed-access-tokens/)). Lesson: after an incident, rotate everything that could have been seen, not just what you know was used.
- **A third-party AI tool led to a platform's env vars (Vercel, April 2026).** A compromise of a third-party AI tool an employee used led to that employee's Google Workspace account, then their Vercel account. The attacker enumerated and decrypted customers' environment variables that were not marked sensitive; customers were told to rotate them and to mark secrets as sensitive ([Vercel](https://vercel.com/kb/bulletin/vercel-april-2026-security-incident)). Lessons: use your platform's write-only secret type, and treat AI tools connected to your work accounts as having that account's access.
- **Weak defaults after a registrar migration (Squarespace domains, 2024).** Crypto projects whose domains moved from Google Domains to Squarespace had their DNS hijacked; researchers blamed migrated accounts that could be claimed by email without the old MFA ([KrebsOnSecurity](https://krebsonsecurity.com/2024/07/researchers-weak-security-defaults-enabled-squarespace-domains-hijacks/)). Squarespace disputed parts of this. Lesson: the registrar account controls everything else; check its login, 2FA and recovery email whenever anything about it changes.
- **A key in a public repo for five years (Toyota T-Connect, 2022).** A subcontractor pushed code with a data-server access key to a public GitHub repo in 2017; it was found and changed in September 2022, after exposing up to 296,019 customer email addresses and IDs ([TechCrunch](https://techcrunch.com/2022/10/12/toyota-customer-email-addresses-exposed/)). Lesson: contractors need the same secret handling rules as staff, and nobody should need a raw production key to write code.
- **Chat is a credential store attackers read.** EA's 2021 breach started with a stolen session cookie used to get into Slack, where the attackers talked IT support into network access ([Vice](https://www.vice.com/en/article/how-ea-games-was-hacked-slack)). In 2024 about 1.1 TB from roughly 10,000 Disney Slack channels leaked after an employee installed malware disguised as an AI tool ([US DOJ](https://www.justice.gov/usao-cdca/pr/santa-clarita-man-agrees-plead-guilty-hacking-disney-employees-computer-downloading)). Anything ever pasted in those channels went with it.
- **Leaks are growing, and AI-assisted code leaks more.** GitGuardian's 2026 report counts 28.65M new secrets on public GitHub in 2025 (up 34%), finds Claude Code-assisted commits leaking secrets at 3.2% against a 1.5% baseline, finds 24,008 secrets in MCP configuration files, and finds over 64% of secrets confirmed valid in 2022 still valid in January 2026 ([GitGuardian](https://blog.gitguardian.com/the-state-of-secrets-sprawl-2026/)).

## The model: three kinds of secret, three homes

Most confusion comes from treating every secret the same. Split them:

| Kind | Examples | Lives in | Used by | Never in |
|---|---|---|---|---|
| **Human logins** | Dashboard logins, admin panels, SaaS tools, TOTP seeds and passkeys for shared accounts | Team **password manager**, one vault per team or client, one account per person | People, through the password manager | Browser profiles synced to personal accounts, notes apps, spreadsheets, chat |
| **Machine secrets** | API keys, database URLs, webhook secrets, deploy tokens, `.env` values | Platform secret store (Cloudflare, Vercel, GitHub Actions) for production; a **secret manager** or encrypted file for development and CI | Code, injected at runtime | Git (except encrypted), chat, tickets, prompts, AI context files, laptops in plaintext |
| **Roots of trust** | Cloud root and owner accounts, registrar, billing owner, password manager recovery kit, backup encryption key, recovery codes, hardware keys | A **break-glass** vault with two named holders, plus an **offline** copy in a safe place | Almost nobody, almost never; every use is logged and reviewed | Anyone's daily-driver account; a single person's phone or head |

Write every item down in an **access register** ([`templates/access-register.md`](../templates/access-register.md)): what it is, who owns it, who is the backup owner, where it is stored, what 2FA protects it, where its recovery codes are, when it was last rotated, and who has access. Onboarding, offboarding, handover and the bus-factor plan below all read from that one list. CIS Controls v8.1 starts account management with exactly this inventory (safeguards 5.1 and 5.5).

## The decisions

### Individual accounts first; shared logins only when there is no other way

Every person gets their own account on every service that supports teams: GitHub, Cloudflare, Vercel, Supabase, the email provider, Google Workspace or Microsoft 365. Individual accounts mean individual 2FA, an audit log that names a person, and offboarding that is one click instead of a password change everyone has to learn about.

A shared login is acceptable only where the service has no team seats (some registrars, social media accounts, small vendors). Then: the login lives in the password manager's shared vault, the 2FA seed or passkey lives there too (next section), and the account is in the access register with an owner.

**Company-owned, not personal.** Create provider accounts with a company address you control (a role address such as `ops@` on your own domain, not a personal Gmail), and make sure at least two people can reach that inbox. The founder's personal account owning the production Cloudflare account is a bus-factor problem and a handover problem waiting to happen.

### Where 2FA lives for a shared account

For an account several people must reach, the second factor has to be shareable without making it weaker. In order of preference:

1. **The service supports multiple users: use them.** Each person enrols their own passkey or security key. Nothing to share.
2. **The service supports several security keys or passkeys on one account: register one per person**, plus a spare kept in the break-glass location. AWS, for example, allows up to 8 MFA devices per root or IAM user ([AWS](https://aws.amazon.com/about-aws/whats-new/2022/11/aws-identity-access-management-multi-factor-authentication-devices)).
3. **Only one TOTP seed is possible: store the seed in the team password manager**, in the same item as the login, in a vault only the people who need it can open. Everyone who can open it can generate codes; removing someone from the vault removes their access (after you rotate the password and re-enrol the seed, see the offboarding runbook). 1Password, Bitwarden (Teams and Enterprise members), Proton Pass, Keeper and NordPass all store TOTP seeds on login items.
4. **Never:** the seed on one person's personal phone, screenshots of the QR code, or the seed in an authenticator that syncs to a personal cloud account. When that person is on holiday, ill or gone, the account is locked, and if that cloud account is phished, every seed goes with it (Retool, above).

**Isn't the TOTP seed next to the password a single point of failure?** Yes, partly: if the vault falls, both factors fall. That is the trade-off. It still blocks the most common attacks (password reuse, credential stuffing, infostealer password dumps), it removes the "one phone" bus factor, and it makes offboarding possible. Use it for shared accounts that cannot do better. For the accounts that control everything (email domain admin, registrar, cloud root, password manager admin), use per-person hardware keys or passkeys instead.

### Which second factor, for which account

| Account | Use | Avoid |
|---|---|---|
| Password manager admin, email domain admin (Google Workspace super admin, Microsoft 365 global admin), registrar, cloud root, GitHub org owners | **Two hardware security keys per person** (one daily, one spare stored apart), or platform passkeys plus one hardware key as backup | SMS, email codes, a single key with no spare |
| Everyday team accounts (GitHub, Vercel, Supabase, Cloudflare members) | Passkeys or security keys; an authenticator app where those aren't offered | SMS |
| Shared single-login accounts | TOTP seed or passkey stored in the team password manager | One person's phone |
| Recovery codes for all of the above | Printed or stored in the break-glass vault and an offline copy | The same vault item the 2FA protects, with no other copy |

Why:

- **Phishing-resistant is the goal.** NIST SP 800-63B-4 (final, July 2025) requires verifiers at AAL2 to offer at least one phishing-resistant option and allows syncable passkeys at AAL2, but not at AAL3, which needs a non-exportable key ([NIST 800-63B-4 §2.2.2, §2.3.2, Appendix B](https://pages.nist.gov/800-63-4/sp800-63b.html)). CISA calls FIDO/WebAuthn the only widely available phishing-resistant MFA, with number matching as a stopgap for push apps ([CISA fact sheet](https://www.cisa.gov/sites/default/files/publications/fact-sheet-implementing-phishing-resistant-mfa-508c.pdf)).
- **SMS is the weakest option.** NIST marks phone (PSTN) out-of-band verification as "restricted" and does not allow email for out-of-band authentication (§3.1.3.3). CISA's December 2024 guidance for highly targeted people says to migrate away from SMS MFA and to put a PIN on the mobile carrier account ([CISA](https://www.cisa.gov/sites/default/files/2024-12/guidance-mobile-communications-best-practices.pdf)). Where SMS is the only option, use a number that isn't public and lock the carrier account.
- **Two keys per person.** A single hardware key is a single point of failure: lose it and you are into account recovery, the weakest flow on every service. Register a spare at the same time as the primary and store it somewhere else ([Yubico](https://docs.yubico.com/software/yubikey/tools/authenticator/auth-guide/ykauth-register-spare-key.html)). Budget for it: see [hardware keys](#hardware-security-keys) below.
- **Security keys aren't magic either.** The EUCLEAK side channel (September 2024) affected YubiKey 5 Series firmware before 5.7; it needs physical access and expensive equipment, and existing keys cannot be updated in place ([Yubico YSA-2024-03](https://www.yubico.com/support/security-advisories/ysa-2024-03), [NinjaLab](https://ninjalab.io/EUCLEAK/)). For a small team this means: still use them, keep them physically safe, and replace a lost key's registration at once.

**Account recovery is the back door.** Attackers who can't beat your 2FA call support, claim to be you and ask for a reset; EA's attackers talked IT support into access ([Vice](https://www.vice.com/en/article/how-ea-games-was-hacked-slack)). For each root account: set recovery to a company address with its own hardware-key 2FA, remove old phone numbers, store recovery codes in the break-glass vault, and where the provider offers a support PIN or "verified contacts", set it. Internally, never reset someone's access because of a chat message or a call alone: confirm on a second channel you already know (a call to their known number, or in person).

**Enforce it at the organisation level, not by asking nicely:**

| Service | How | Plan |
|---|---|---|
| GitHub organisation | Settings → Authentication security → require 2FA; optionally "only allow secure two-factor methods", which blocks SMS ([GitHub docs](https://docs.github.com/en/organizations/keeping-your-organization-secure/managing-two-factor-authentication-for-your-organization/requiring-two-factor-authentication-in-your-organization)). Outside collaborators without 2FA are removed | All plans |
| Google Workspace | Enforce 2-Step Verification; choose "any except text and phone codes" or "only security key" (passkeys count) ([Google](https://knowledge.workspace.google.com/admin/security/deploy-2-step-verification)) | Check your edition |
| Cloudflare | Super Administrators can turn on 2FA enforcement for all members ([Cloudflare docs](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/)) | All plans |
| Vercel | Team owners: Settings → Security & Privacy ([Vercel docs](https://vercel.com/docs/two-factor-enforcement)). Vercel also announced that every account must set up an authenticator app by 2027-01-20 ([Vercel changelog](https://vercel.com/changelog/two-factor-authentication-required-for-all-vercel-accounts-by-january-20-2027)) | All plans |
| Supabase | Organisation MFA enforcement, owners only ([Supabase docs](https://supabase.com/docs/guides/platform/mfa/org-mfa-enforcement)) | Pro, Team, Enterprise |
| AWS | Root user MFA is enforced across all account types since June 2025 ([AWS](https://aws.amazon.com/about-aws/whats-new/2025/06/aws-iam-mfa-root-users-across-all-account-types)) | All |
| Microsoft Azure / Entra | MFA required for the Azure portal and admin centres since October 2024, and for Azure Resource Manager (CLI, PowerShell, APIs) from October 2025 ([Microsoft](https://learn.microsoft.com/en-us/entra/identity/authentication/concept-mandatory-multifactor-authentication)) | All |

### Choosing a team password manager

What matters for a small team, in order:

1. **End-to-end encryption** (the vendor can't read your vault), with a published security design.
2. **Shared vaults with roles** and the ability to remove a person in one step.
3. **TOTP and passkey storage in shared items.**
4. **Secure external sharing** (expiring links) so you never paste a secret into chat or email.
5. **Account recovery for the organisation** that doesn't depend on one person: a second admin at minimum.
6. **Independent audits** you can read, and a vendor incident history you have looked at.
7. **Developer features** if you need them: CLI, secret references, service accounts, SSH agent.

LastPass's 2022 breach is the reason point 6 is on the list. Its consequences are still unfolding years later (the ICO fine, the US class action settlement, the linked thefts above). If you still use it, at minimum change the master password to a long unique passphrase, check that your PBKDF2 iterations are at the current default, and rotate anything that was stored in the vault before December 2022, starting with crypto keys, cloud root accounts and anything else valuable.

### Machine secrets: platform store, secret manager or encrypted file?

| Option | Good for | Trade-off |
|---|---|---|
| **Platform secret store only** (`wrangler secret put`, Vercel Secret/Sensitive variables, GitHub Actions secrets) | Production values for one app on one platform | Write-only, so values must also live somewhere you can read them for rotation and recovery (the password manager). No single view across platforms |
| **Secret manager** (Doppler, Infisical, Phase, 1Password Environments, Bitwarden Secrets Manager, cloud KMS-backed managers) | Several people, several environments, several platforms; developer machines and CI pull values at runtime | One more vendor holding everything; plan for its compromise (CircleCI, above). Per-seat pricing |
| **Encrypted file in git** (dotenvx, SOPS + age, git-crypt) | Solo founders and tiny teams; config versioned with code; no extra service | Whoever has the private key reads every version in history. Revoking someone means rotating every value, not just the key. git-crypt cannot revoke access at all and leaves file names and sizes visible ([git-crypt](https://github.com/AGWA/git-crypt)) |
| **Cloud provider managers** (AWS Secrets Manager, GCP Secret Manager, Azure Key Vault, HashiCorp Vault / OpenBao) | Teams already on that cloud, or with strict audit needs | Overkill and more to operate for a typical small web product |

For CI, prefer **OIDC federation** over stored cloud keys: GitHub Actions exchanges a short-lived token per job with AWS, Azure, GCP or Vault, so there is no long-lived key to leak or hand over ([GitHub docs](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect)). Use GitHub **environments** for production secrets so only jobs targeting that environment receive them. Note that required reviewers and wait timers on environments work on public repositories, but on private repositories only on GitHub Enterprise; Free, Pro and Team don't get them for private repos ([GitHub docs](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)).

On Vercel, mark every secret as write-only. Vercel's docs (checked 2026-12-22) now call these **Secret** variables, with older **Sensitive** variables counted as Secret, and replaced the "Enforce Sensitive Environment Variables" team policy with "Separate Production Secret Values" ([Vercel docs](https://vercel.com/docs/environment-variables/sensitive-environment-variables)). The April 2026 incident above affected only variables that were not marked sensitive.

### SSO and SCIM: when are they worth it?

Single sign-on means one company identity (Google Workspace or Microsoft Entra) logs people into everything; SCIM provisioning means removing someone there removes them everywhere. For offboarding, that is the dream. The catch is the **"SSO tax"**: many vendors put SSO only on their most expensive plan. [sso.tax](https://sso.tax/) tracks the price jump per vendor.

Practical rule for a small team:

- **Always:** use Google Workspace or Microsoft 365 as the identity, and use "Sign in with Google/Microsoft" on every service that offers it on your plan. That is free SSO in practice: disabling the Workspace account blocks those logins (but not existing sessions or API tokens; revoke those too).
- **Free or cheap SSO worth turning on:** Cloudflare dashboard SSO is on every plan since September 2025 ([Cloudflare](https://developers.cloudflare.com/changelog/2025-09-25-sso-for-all/)); Cloudflare Zero Trust (Access) is free for teams under 50 users ([Cloudflare](https://www.cloudflare.com/plans/zero-trust-services/)) and can put SSO in front of internal tools; Google Workspace includes SSO and the SAML app catalogue in all Business editions, with auto-provisioning capped at 3 apps on Business Starter ([Google](https://knowledge.workspace.google.com/admin/getting-started/editions/compare-business-editions)).
- **Pay the SSO tax when** you have around 10 or more people, frequent joiners and leavers, contractors, or a customer or auditor asking for it. Below that, a written offboarding runbook plus the access register gets you most of the benefit. Check plan requirements: GitHub SAML SSO needs Enterprise Cloud ([GitHub](https://docs.github.com/en/enterprise-cloud@latest/organizations/managing-saml-single-sign-on-for-your-organization/about-identity-and-access-management-with-saml-single-sign-on)); Supabase dashboard SSO needs Team or Enterprise ([Supabase](https://supabase.com/docs/guides/platform/sso)); Vercel SAML is Enterprise, or a $300/month add-on on Pro ([Vercel](https://vercel.com/docs/saml)).

### Sharing a secret with one person, once

**Never in plaintext over Slack, Teams, email, WhatsApp, SMS, tickets, docs or AI chats.** Not because the transport isn't encrypted, but because of what happens afterwards:

- **Retention.** Paid Slack workspaces keep messages and files forever unless an owner sets a limit ([Slack](https://slack.com/help/articles/203457187-Customize-message-and-file-retention-policies)). Email lives in every mailbox, every backup and every device that synced it.
- **Search and exports.** Anyone who later gets into the workspace (EA, Uber, Disney above) can search for `password`, `key` or `sk_`. Workspace owners can export data, including private channels and DMs on higher plans ([Slack](https://slack.com/help/articles/201658943-Export-your-workspace-data)).
- **Integrations.** Bots, AI assistants, link previews and third-party apps read the channel. A message is copied to more places than you think.
- **No expiry and no revocation.** You cannot unsend a secret from someone's notifications, backups or archive.

What to do instead, in order:

1. **Don't share the secret; share access.** Add the person to the provider (their own account) or to the password manager vault. Next best: create a **new key just for them**, scoped and with an expiry, so it can be revoked without affecting anyone else.
2. **Share the item from the password manager.** 1Password item links expire after a set period (presets from 1 hour to 30 days) and can be limited to specific email addresses that the recipient verifies ([1Password](https://support.1password.com/share-items/)). Bitwarden Send is end-to-end encrypted, with expiry, a maximum access count and an optional password, and is deleted after at most 31 days; free plans can send text ([Bitwarden](https://bitwarden.com/help/about-send/)). Proton Pass secure links expire (default 7 days, maximum 30) with an optional view limit ([Proton](https://proton.me/support/secure-link-sharing-browser)).
3. **Self-hosted one-time link** when you have no password manager in common. [Yopass](https://github.com/jhaals/yopass) (Apache-2.0) encrypts in the browser and keeps the key in the URL fragment, which never reaches the server. Onetimesecret is open source and self-hostable, but encrypts on the server ([onetimesecret](https://github.com/onetimesecret/onetimesecret)).
4. **Split the channel:** send the link by one channel and the link password by another (a call, or a different app).

**Avoid unknown "secure note" sites.** Lookalike Privnote clones bought search ads and silently swapped crypto addresses inside notes; because notes self-destruct, victims could not check what was sent ([KrebsOnSecurity, 2020](https://krebsonsecurity.com/2020/06/privnotes-com-is-phishing-bitcoin-from-users-of-private-messaging-service-privnote-com/), [2024](https://krebsonsecurity.com/2024/04/fake-lawsuit-threat-exposes-privnote-phishing-sites/)). Type the address of a tool you already trust; don't search for it.

**If a secret was pasted in chat anyway:** delete the message, rotate the secret (deleting is not enough: notifications, exports and integrations already have it), and record it in the access register.

### Passkeys in a team

Passkeys are now portable between people and tools, with caveats:

- 1Password shares passkeys through shared vaults and with guests ([1Password](https://1password.com/blog/how-save-manage-share-passkeys-1password)). Proton Pass stores passkeys on all plans including the free business tier. Keeper shares them vault to vault. Apple's Passwords app shares passwords and passkeys in groups, but people who leave a group may keep what was already shared ([Apple](https://support.apple.com/guide/passwords/mchlc00a3602)). Dashlane's help centre says passkeys can't be shared yet ([Dashlane](https://support.dashlane.com/hc/en-us/articles/32831790815506)).
- Moving passkeys between managers uses the FIDO Credential Exchange format; FIDO lists CXF 1.0 as a Proposed Standard (March 2026) while the protocol, CXP, is still a draft ([FIDO Alliance](https://fidoalliance.org/specifications-credential-exchange-specifications/download-credential-exchange-specifications/)). Apple and Bitwarden already ship it on recent OS versions ([Bitwarden](https://bitwarden.com/blog/security-vendors-join-forces-to-make-passkeys-more-portable-for-everyone/)). Don't plan a migration around it without testing.
- A **shared** passkey is a syncable authenticator: fine for everyday accounts (NIST AAL2), not a replacement for per-person hardware keys on root accounts.

## Recommendations by team size and budget

These are starting points, not endorsements ([DISCLOSURE.md](../DISCLOSURE.md)). Pick one tool per job and use it everywhere; two half-adopted password managers are worse than one.

### Solo founder

| Job | Free stack | Paid stack (small monthly cost) |
|---|---|---|
| Password manager | Bitwarden Free, or Proton Pass Free | Bitwarden Premium ($19.80/year, adds TOTP codes and file Send) or 1Password individual |
| Machine secrets | Platform stores for production; dotenvx or SOPS + age for local `.env`; Infisical or Bitwarden Secrets Manager free tiers if you want a dashboard | Same, or Doppler/Infisical free tiers until you hire |
| 2FA | Passkeys and an authenticator app; TOTP seeds of shared-style accounts in the password manager | **Two hardware keys** for email, registrar, cloud, password manager (from about €36 each) |
| Roots of trust | Recovery codes printed and stored offline; password manager emergency kit in a safe place | Same, plus a sealed copy with a trusted person or a lawyer (bus-factor plan) |

The biggest solo risk is not an attacker: it is you being unreachable. Do the [bus-factor plan](#runbook-7-bus-factor-plan) even when you are alone.

### Team of 2 to 10

| Job | Free stack | Paid stack |
|---|---|---|
| Identity | Google Workspace or Microsoft 365 is not free, so use individual accounts on every provider with org-enforced 2FA | Google Workspace or Microsoft 365 as the identity, "Sign in with Google/Microsoft" everywhere, Cloudflare Access (free under 50 users) for internal tools |
| Password manager | **Proton Pass Basic** (free for teams up to 30, shared vaults with roles, TOTP, passkeys, secure links; no SSO or activity log), or Bitwarden's free 2-person organisation | **1Password Teams Starter Pack** ($24.95/month flat up to 10 people) or **Bitwarden Teams** ($4/user/month); 1Password Business or Bitwarden Enterprise when you need SSO, policies and admin account recovery |
| Machine secrets | Platform stores + GitHub environments + OIDC; Infisical (5 identities) or Phase (5 users) free cloud, or self-hosted Infisical/Phase | Doppler Team ($21/user/month), Infisical Pro ($20/identity/month annual), Phase Pro ($10/user/month), 1Password Environments or Bitwarden Secrets Manager Teams ($6/user/month) |
| 2FA | Org-level enforcement on GitHub, Cloudflare, Vercel, Supabase; authenticator apps or passkeys | Two hardware keys for each admin; security-key-only policy for admins in Workspace |
| Roots of trust | Two named break-glass holders, sealed recovery codes | Same, with the break-glass vault in the paid password manager and an audit trail |

### Agency or freelancer building for clients

The rule: **the client owns the accounts from day one; you are invited.** You never create a production account on your own email that you will later have to "give" to the client.

- The client creates (or you create with them, on their company address and their card) the registrar, Cloudflare, Vercel/Supabase, email provider and Google Workspace accounts, and invites you as a member or admin.
- Keep one vault **per client** in your password manager for anything that can't be a personal invite. 1Password guests (5 on the Starter Pack, 20 on Business; a guest sees one vault) and Proton Pass shared vaults fit this well; Bitwarden collections per client work too.
- Use a secret manager project per client, or none, so handover is "invite the client, remove yourself".
- Contracts: write down who owns which account and what happens at the end of the engagement. The handover runbook below is the checklist.

## Tools compared

> **Independence.** This playbook has no financial relationship, affiliation, sponsorship or referral arrangement with any product or company named here. Nothing here is paid placement. Products are listed for illustration; prices and features change, so check the vendor's current documentation. See [DISCLOSURE.md](../DISCLOSURE.md).

All prices **checked 2026-12-22**, in **USD per user per month, billed annually**, unless stated. "Unverified" means the vendor page could not be read or did not state it: check current price.

### Team password managers

| Product | Best for | Free tier | Paid (check current price) | Open source / self-host | Encryption | Audits and certifications (vendor-listed) | Notable incidents | Solo / 2-10 / agency |
|---|---|---|---|---|---|---|---|---|
| [1Password](https://1password.com/business-pricing) | Polished team UX; developer features (`op run`, service accounts, SSH agent, Environments); guests | None | Teams Starter Pack $24.95/month flat for up to 10; Business $8.99 | No / no (Connect server is self-hosted) | E2E; account password plus 128-bit Secret Key ([design](https://agilebits.github.io/security-design/key-security-features.html)) | SOC 2 Type 2; ISO 27001, 27017, 27018, 27701 ([list](https://support.1password.com/security-assessments/)) | Okta support breach 2023 reached its Okta admin; no user data accessed ([1Password](https://1password.com/blog/okta-incident)) | Good / very good / very good (guests per client vault, expiring links) |
| [Bitwarden](https://bitwarden.com/pricing/) | Budget teams; open source; self-hosting | Free (1 user); free 2-person organisation | Premium $19.80/year; Teams $4; Enterprise $6 (SSO, policies, self-host) | Yes (AGPL v3 plus a Bitwarden License part) / yes, Enterprise | E2E, zero-knowledge | SOC 2 Type II, SOC 3, ISO 27001; Cure53 audits yearly 2021 to 2025 ([list](https://bitwarden.com/help/is-bitwarden-audited/)) | None found | Very good / very good / good (collections per client) |
| [Proton Pass](https://proton.me/business/pass/pricing) | Privacy-focused teams; best free team tier | **Pass Basic: free for teams up to 30** (shared vaults, TOTP, passkeys, secure links) ([Proton](https://proton.me/business/blog/proton-pass-basic)) | Essentials $1.99; Professional $4.99 (SSO, SCIM, activity logs) | Apps open source / no | E2E, metadata encrypted too ([security](https://proton.me/pass/security)) | Cure53 audit 2023 ([report](https://cure53.de/pentest-report_proton-pass.pdf)); SOC 2 Type II 2025 ([Proton](https://proton.me/blog/soc-2)) | None found | Good / very good / good |
| [Dashlane](https://www.dashlane.com/pricing) | Mid-size businesses wanting credential-risk features | None (free plan ended 2025-09-16) | Omnix Password Management $8 | No / no | Zero-knowledge ([whitepaper](https://www.dashlane.com/security/white-paper)) | SOC 2 Type II, ISO 27001 (vendor-stated; certificate dates not checked) | None found | Poor / costly / unverified for guests; passkeys not shareable yet |
| [Keeper](https://www.keepersecurity.com/pricing/business-and-enterprise.html) | Compliance-heavy or government-adjacent teams | Limited personal free tier (unverified) | Business Starter from $2 (5 to 10 users), Business from $4, Enterprise from $6 ([Keeper blog, prices as of July 2026](https://www.keepersecurity.com/blog/2023/04/06/choosing-the-right-keeper-plan-for-your-business/)); Secrets Manager add-on: unverified | No / no | Zero-knowledge ([model](https://docs.keeper.io/enterprise-guide/keeper-encryption-model)) | SOC 2, ISO 27001/27017/27018, FedRAMP High, FIPS 140-3 ([security](https://www.keepersecurity.com/security.html)) | 2017 browser-extension flaw found by Google Project Zero, fixed in about a day ([SiliconANGLE](https://siliconangle.com/2017/12/17/critical-vulnerability-found-password-manager-bundled-windows-10/)) | Overkill / good / good (one-time share links) |
| [NordPass](https://nordpass.com/plans/business/) | Teams wanting a simple business manager | Personal free tier | Unverified (vendor page blocked automated checks): check current price | No / no | Zero-knowledge (vendor-stated) | Cure53 audits 2020, 2021; ISO 27001 and SOC 2 Type 2 for Business ([NordPass](https://nordpass.com/blog/soc-2-type-2-audit/)) | None found | Fair / good / fair |
| [LastPass](https://www.lastpass.com/pricing) | Existing customers only | Free, one device type | Teams $4.25 (up to 50 users); Business $7 (read from the pricing page's price table) | No / no | Zero-knowledge, PBKDF2-SHA256 600,000 iterations default | SOC 2 Type II, ISO 27001, 27701 ([trust centre](https://www.lastpass.com/trust-center)) | **2022 breach** of source code and encrypted vault backups; ICO £1.2M fine 2025; US class action settlement ([summary above](#what-goes-wrong)) | Not recommended for new setups |
| [Vaultwarden](https://github.com/dani-garcia/vaultwarden) | Hobbyists self-hosting a Bitwarden-compatible server | Free | n/a | Yes (AGPL-3.0) / self-host only | Uses Bitwarden clients, so client-side encryption | No published independent audit; not affiliated with Bitwarden | n/a | Hobby use only; avoid for client handover |

### Secrets managers and encrypted env files

| Product | Best for | Free tier | Paid (check current price) | License / self-host | Encryption model | Certifications (vendor-listed) | Fit |
|---|---|---|---|---|---|---|---|
| [Doppler](https://www.doppler.com/pricing) | Hosted, low-effort env management across platforms; `doppler run` | Developer: 3 users free, then $8/user up to 25; 10 projects, 4 environments, 3 days of logs | Team $21 | CLI Apache-2.0 / no self-host found | AES-256-GCM with tokenisation ([security](https://www.doppler.com/security)) | SOC 2, ISO 27001 | Solo, 2-10 |
| [Infisical](https://infisical.com/pricing) | Open-source secret manager; self-hosting; machine identities | 5 identities (people plus machines), 3 environments | Pro $20/identity ($23 monthly) | MIT except `ee/` / yes, free | Vendor-managed encryption; see its security docs | SOC 2, HIPAA, FIPS 140-3 ([trust](https://trust.infisical.com)) | Solo, 2-10, agency (client can self-host) |
| [Phase](https://phase.dev/pricing) | Cheap E2E secret manager; self-host | 5 users or service accounts, 3 apps | Pro $10/user; Enterprise $25 | MIT except `ee/` / yes, free | End-to-end (XChaCha20-Poly1305, X25519) | Claims SOC 2 Type 2 ([trust](https://trust.phase.dev)) | Solo, 2-10, agency |
| [1Password Environments / Secrets Automation](https://www.1password.dev/environments/) | Teams already on 1Password; `.env` mounted without writing to disk | With a 1Password plan | Included plans: unverified | No | E2E | As 1Password | 2-10 on 1Password |
| [Bitwarden Secrets Manager](https://bitwarden.com/products/secrets-manager/) | Teams on Bitwarden; cheap machine accounts | 2 users, 3 projects, 3 machine accounts | Teams $6 (20 machine accounts); Enterprise $12 | Open source / Enterprise | E2E, zero-knowledge | As Bitwarden | Solo, 2-10 |
| [dotenvx](https://dotenvx.com/docs/quickstart/encryption) | Solo founders: encrypted `.env` committed to git, `dotenvx run` | Free | n/a | BSD-3-Clause / n/a | ECIES public key in `.env`, private key in `.env.keys` (never committed) | n/a | Solo; handover = give the private key, then rotate |
| [SOPS](https://github.com/getsops/sops) + [age](https://github.com/FiloSottile/age) | Config in git, encrypted per value, with age or cloud KMS keys | Free | n/a | MPL-2.0 (CNCF) and BSD-3-Clause | Values encrypted, keys visible | n/a | Solo, small teams comfortable with CLI |
| [git-crypt](https://github.com/AGWA/git-crypt) | Legacy setups only | Free | n/a | GPL-3.0 | Whole-file; no revocation or key rotation; names and sizes visible | n/a | Avoid for new projects |
| [Teller](https://github.com/tellerops/teller) | Pulling from several stores into one process | Free | n/a | Apache-2.0 | Delegates to the stores | n/a | Low maintenance (last release May 2024): check before adopting |
| [HashiCorp Vault](https://www.ibm.com/products/hashicorp/pricing) / [OpenBao](https://openbao.org) | Dynamic secrets, PKI, strict audit, big infra | Self-host | HCP Vault Dedicated from $72.92/client/month plus cluster hours (IBM calls these indicative) | Vault BSL 1.1 since 2023; OpenBao MPL-2.0 fork / yes | Server-side, sealed storage | Varies | Overkill for most small teams. HCP Vault Secrets reached end of life in 2026 ([IBM](https://www.ibm.com/support/pages/node/7263986)) |
| [AWS Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) | Apps on AWS | No service-specific free tier | $0.40 per secret per month + $0.05 per 10,000 API calls | Managed | KMS-backed | AWS compliance programme | Teams on AWS |
| [GCP Secret Manager](https://cloud.google.com/secret-manager/pricing) | Apps on Google Cloud | 6 active versions, 10,000 accesses per month | About $0.06 per active version per month | Managed | KMS-backed | Google Cloud compliance | Teams on GCP |
| [Azure Key Vault](https://azure.microsoft.com/en-us/pricing/details/key-vault/) | Apps on Azure | None | $0.03 per 10,000 operations (East US, from the Azure retail price API) | Managed | HSM-backed options | Azure compliance | Teams on Azure |
| [Cloudflare Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/) / [Secrets Store](https://developers.cloudflare.com/secrets-store/) | Workers in this playbook | Included | Secrets Store is in open beta (100 secrets, 1 store per account); no published price | Managed | Encrypted; write-only once set | Cloudflare compliance | Everyone on Workers |
| [Vercel env vars](https://vercel.com/docs/environment-variables/sensitive-environment-variables) | Next.js on Vercel | Included | n/a | Managed | Secret type is write-only | Vercel compliance | Everyone on Vercel; mark secrets as Secret |
| [Supabase Vault](https://supabase.com/docs/guides/database/vault) | Secrets that database functions and triggers need | Included | n/a | Open source extension | libsodium AEAD; key outside the database | n/a | Supabase users; anyone who can read `vault.decrypted_secrets` reads the secrets |
| [GitHub Actions secrets + environments + OIDC](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect) | CI/CD | Included | Environment reviewers on private repos need Enterprise | Managed | Encrypted; OIDC removes stored cloud keys | GitHub compliance | Everyone |

### Hardware security keys

| Key | Price (checked 2026-12-22) | Notes |
|---|---|---|
| [Yubico Security Key NFC / C NFC](https://www.yubico.com/store/) | €35.96 (EU store, incl. VAT) | FIDO2/passkeys only; cheapest good option for "two keys per person" |
| [YubiKey 5 NFC / 5C NFC](https://www.yubico.com/store/) | €71.92 (EU store, incl. VAT) | Adds TOTP storage, PIV, OpenPGP; buy firmware 5.7 or later |
| [Google Titan](https://store.google.com/product/titan_security_key) | $30 USB-A/NFC, $35 USB-C/NFC at its 2023 relaunch ([9to5Google](https://9to5google.com/2023/11/15/titan-security-key-passkey/)); current store price unverified | FIDO2/passkeys |
| [Nitrokey 3A NFC / 3C NFC](https://shop.nitrokey.com/shop) | €60 / €65 (VAT treatment unverified) | Open-source firmware |

### Identity and SSO

| Product | Price (checked 2026-12-22) | Notes |
|---|---|---|
| [Google Workspace](https://workspace.google.com/pricing) | Check current price | SSO and SAML app catalogue in all Business editions; 2SV enforcement incl. security-key-only |
| [Microsoft Entra ID](https://www.microsoft.com/en-us/security/business/microsoft-entra-pricing) | Free tier; P1 $7, P2 $10 | Conditional access needs P1 |
| [Okta Workforce Identity](https://www.okta.com/pricing/) | Starter $6, $1,500 annual minimum | SSO, MFA, directory |
| [JumpCloud](https://jumpcloud.com/pricing) | SSO package $11 ($13 monthly); no permanent free tier shown, 30-day trial | Directory, SSO, device management |
| [Cloudflare Zero Trust](https://www.cloudflare.com/plans/zero-trust-services/) | Free under 50 users; $7 pay-as-you-go | SSO in front of internal apps; dashboard SSO free on all plans |

## Runbooks

Copy these into your own repo and fill in the names. The access register is the input to every one of them.

### Runbook 1: onboarding a person

1. **Decide the role first**, from the register: which accounts, which vaults, which environments. Default to the least: read-only, staging only, no billing.
2. **Create their identity:** a Workspace or Microsoft 365 account on your domain, 2FA enforced from day one (Google Workspace lets you give new users an enrolment window).
3. **Password manager:** invite them; add them to the vaults their role needs, not "All".
4. **Providers:** invite them with their own account to GitHub (team with the right repo permissions), Cloudflare, Vercel, Supabase and the rest, each with the narrowest role. Org-level 2FA enforcement means they can't skip it.
5. **Hardware keys** for anyone getting admin rights: two keys, both registered, spare stored apart.
6. **Development secrets:** give access to the secret manager's development environment, or the dotenvx private key for development only. Production values: not until needed, and ideally never on a laptop.
7. **Record it** in the register: who, what, when, approved by whom. CIS safeguard 6.1 calls this the access-granting process.
8. **Brief them** on this chapter's three rules: no secrets in chat, no personal-profile password saving, report a lost device within the hour.

### Runbook 2: offboarding within the hour

Use [`templates/offboarding-checklist.md`](../templates/offboarding-checklist.md). The order matters: **cut the identity, kill sessions, remove access, then rotate what they knew.** CIS safeguard 6.2 asks for access to be revoked on termination; ISO 27001:2022 Annex A 6.5 covers responsibilities after someone leaves.

**In the first 15 minutes (do this even before the conversation ends, for an involuntary exit):**

1. Suspend their Workspace or Microsoft 365 account, and sign them out of all sessions. With SSO, this blocks new logins everywhere it is wired up.
2. Remove them from the password manager (or suspend), and transfer ownership of anything in their private vault that belongs to the company.
3. Remove them from GitHub (organisation and any outside-collaborator access), Cloudflare, Vercel, Supabase, the registrar, the email provider, the domain's DNS host, payment and analytics dashboards, and team chat.
4. Revoke their personal API tokens, SSH keys, deploy keys, OAuth app grants and CLI sessions on each provider. Removing a member does not always revoke tokens they created: check each provider's token list.

**In the next 45 minutes:**

5. **Rotate every shared secret they could read.** The register's "who has access" column lists them: shared-account passwords (and re-enrol the TOTP seed, because they may have copied it), production API keys they handled, webhook secrets, database passwords, the dotenvx or SOPS private key if they had it (then re-encrypt), break-glass codes if they were a holder. Use the two-key overlap from [operations](operations.md#3-runbook-rotate-the-webhook-secret-without-downtime) to avoid downtime.
6. **Devices:** company laptop and keys returned; wipe or lock managed devices. Remove their hardware keys from every account where they were registered.
7. **Ownership transfer:** documents, repositories, calendar, domains, any account where they were the billing or primary owner.
8. **Check audit logs** for the last few weeks: unusual exports, new tokens, new members, DNS changes ([chapter 03](03-accounts-and-2fa.md)).
9. **Record** the date and what was rotated in the register. Anything you could not rotate today gets an owner and a date.

For a contractor or agency, same steps; it is faster if they only ever had invited accounts and a scoped client vault.

### Runbook 3: rotating a shared secret

1. **Find every place it is used** from the register and a repo search. A rotation with an incomplete list causes an outage.
2. **Create the new value** at the provider (a new key, not an edit of the old one) with the narrowest scope and an expiry if offered.
3. **Store the new value** in the password manager or secret manager first.
4. **Deploy it** everywhere it is used: platform stores, CI, secret manager environments. Where the code supports two values at once (`*_PREVIOUS` pattern), use the overlap.
5. **Verify** with a real request in each environment.
6. **Revoke the old value** at the provider. Deleting it from your stores is not revocation.
7. **Record** the rotation date. If the reason was a leak, check the provider's logs for use of the old key since the leak.

### Runbook 4: handing a project to a client or a buyer

The goal is a clean break: after handover, the client controls every account and **you** cannot get in unless they invite you back.

1. **Inventory** everything in the register for this project: domain and registrar, DNS, hosting, database, email sending, analytics, payment provider, code repository, CI, error monitoring, third-party APIs, social accounts, and the secrets in each.
2. **Transfer ownership of accounts**, not passwords. Most providers support it: transfer the GitHub repository or organisation; transfer Vercel/Supabase projects or invite the client as owner and remove yourself; transfer the domain to the client's registrar account (unlock, auth code, client confirms); for Cloudflare, add the client as Super Administrator, then remove yourself. Move billing to the client's card at the same time.
3. **For anything that can't be transferred**, change its login email to the client's address, have the client enrol **their own** 2FA, and give them the recovery codes in their password manager (shared via an expiring link, never email).
4. **Rotate every secret you ever saw.** You had them; after handover you shouldn't. Rotate API keys, webhook secrets, database passwords, the encrypted-env private key and any service account tokens, then put the new values only in the client's stores. This also protects you: if a key leaks later, it can't have been yours.
5. **Hand over documentation:** the access register (without secret values), the environment variable *names* and where each is set, the runbooks, and the backup and restore procedure ([chapter 11](11-backups.md)).
6. **Remove yourself** from every account, delete your local copies (`.env`, `.env.keys`, database dumps), and confirm in writing what you removed.
7. **For a sale of the business or product:** the same steps, plus the buyer's due diligence will ask for the register, access logs and proof of rotation. Do the rotation after the deal closes and the buyer has control, and keep a signed record of the handover date.

### Runbook 5: break-glass access

Break-glass is the sealed emergency route into the accounts that control everything, for when the normal admin is locked out, unreachable or compromised.

1. **What goes in it:** the password manager's organisation recovery (emergency kit or recovery code for an admin account), cloud root and registrar recovery codes, the backup encryption key ([chapter 11](11-backups.md)), the domain email admin's recovery codes, and one spare hardware key per root account.
2. **Where:** a separate vault in the password manager that only two named people can open, **plus** an offline copy (printed, sealed, in a safe or with a lawyer). The offline copy is what survives the password manager itself being unavailable.
3. **Two people, not one.** Name two holders. Where possible, split so neither can act alone (for example, the sealed envelope in one place and the spare key in another).
4. **Every use is an incident.** Opening break-glass means: write down who, when and why; afterwards, rotate every credential in it and reseal. Set an alert where your tools allow it (password manager activity log, provider login alerts).
5. **Test it once a year** with the yearly checks in [operations](operations.md#yearly): can a holder actually get in with only what is in the envelope?

### Runbook 6: lost or stolen device

1. The owner reports it within the hour (part of onboarding).
2. Sign the person out of all sessions in Workspace or Microsoft 365, the password manager and each provider; lock or wipe the device if managed.
3. Remove that device's hardware key or passkey registrations; the person uses their spare key and orders a new one.
4. If the device was unlocked, unencrypted or infected, treat it as an infostealer case: rotate everything that was in the browser, the password manager session, the `.env` files and the CLI configs on it (Snowflake and CircleCI, above).

### Runbook 7: bus-factor plan

What happens to the product if the founder or the only engineer is suddenly unavailable: illness, accident, death or simply lost phone and keys at the same time?

1. **Name a successor** for access, even if they are not technical: a co-founder, a trusted person or a lawyer. Name a technical helper they could hire.
2. **Password manager emergency access:** use the product's emergency-access or account-recovery feature if it has one (check your plan), and put the emergency kit or recovery code in the sealed break-glass envelope either way.
3. **Write a one-page letter** kept with the envelope: what the business runs on, which accounts matter most (domain, email, hosting, payment provider, bank), who the customers are, how to keep the service running or shut it down safely, and who to call.
4. **Keep billing alive:** a second payment method or a second person on the billing account of the registrar, hosting and email, so a cancelled card doesn't take the domain down.
5. **Domain and email first:** the successor must be able to reach the domain registrar and the email domain admin, because those recover everything else.
6. **Review it yearly** with the access register.

### Runbook 8: giving an AI coding agent access to secrets

The agent should be able to **use** secrets (run the app, run tests, call a staging API) without **seeing** them. Anything in its context can be repeated, logged or sent to a tool ([chapter 23](23-ai-agents-and-mcp.md#13-secrets-never-in-prompts-or-context-files)).

1. **Never paste a secret into the chat** or into `AGENTS.md`, `CLAUDE.md`, `.cursor/rules` or any prompt. If one was pasted, rotate it.
2. **Give the agent its own, weaker credentials:** a development or staging key, scoped to one project, read-only where possible, with a short expiry. Never the production service-role key, never an owner token. A leaked agent key should be boring.
3. **Inject at runtime instead of reading files.** Run commands through a secret injector so values go into the process environment, not the conversation:
   ```sh
   op run --env-file=.env.tpl -- npm test      # 1Password: .env.tpl holds op://vault/item/field references, safe to commit
   infisical run -- npm test                   # Infisical (newer CLIs document `infisical secrets-manager run`)
   doppler run -- npm test                     # Doppler
   dotenvx run -- npm test                     # dotenvx: the agent never needs to open .env.keys
   ```
   `op run` also masks secret values that appear in the command's output ([1Password](https://www.1password.dev/cli/secret-references/)). For 1Password, use a **service account** scoped to one vault for agent and CI use, with its own rate limits ([1Password](https://www.1password.dev/service-accounts/)), not a human's unlocked session.
4. **Keep `.env` out of the agent's reach.** Deny reads of `.env*`, `.dev.vars*`, `*.pem`, `*.key` and `.env.keys` in the agent's permission settings (Claude Code `permissions.deny` rules such as `Read(./.env)` and `Read(./.env.*)`; equivalent ignore files in other tools). A deny rule on file tools may not stop a shell command such as `cat .env`; also require approval for shell commands that print files or the environment (`cat`, `env`, `printenv`), or run the agent in a sandbox or container without those files.
5. **MCP server credentials:** reference environment variables in MCP configs rather than writing tokens into them, keep any file that holds a value git-ignored, and give each MCP server its own scoped token ([chapter 23](23-ai-agents-and-mcp.md)). GitGuardian found 24,008 secrets in MCP config files in public code (above).
6. **CI agents:** use OIDC and GitHub environments so an automated agent's workflow gets short-lived credentials only for the job it runs, with production behind an environment the agent's workflow cannot target.
7. **Check what it commits.** Run gitleaks in CI and `node scripts/env-audit.mjs` locally (below); review the diff, not the agent's summary.

## Standards this chapter follows

| Standard | What it says that matters here |
|---|---|
| [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) (final, July 2025) | Single-factor passwords at least 15 characters (8 when used with MFA), at least 64 allowed, no composition rules, **no forced periodic changes** but a change on evidence of compromise, blocklist checks (§3.1.1.2); AAL2 must offer a phishing-resistant option (§2.2.2); syncable passkeys allowed at AAL2, not AAL3 (§2.3.2, Appendix B); SMS "restricted" (§3.1.3.3) |
| [NIST SP 800-57 Part 1 Rev 5](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf) | Keys have a cryptoperiod (§5.3); a compromised key's cryptoperiod ends at once and the key is revoked (§5.5) |
| [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html) | Centralise secrets; least privilege; automate rotation and prefer short-lived credentials; OIDC in CI/CD; audit logs; secret scanning; revoke, rotate and purge on compromise |
| CIS Controls v8.1 | 5.1 inventory of accounts, 5.3 disable dormant accounts, 5.4 dedicated admin accounts, 5.5 inventory of service accounts, 6.1 access-granting process, 6.2 access-revoking process, 6.3 to 6.5 MFA for external apps, remote access and admin access |
| ISO/IEC 27001:2022 Annex A | 5.15 access control, 5.16 identity management, 5.17 authentication information, 5.18 access rights, 6.5 responsibilities after termination, 8.2 privileged access rights, 8.5 secure authentication (titles verified from an ISO-derived source; the standard itself is paywalled) |
| [CISA phishing-resistant MFA](https://www.cisa.gov/sites/default/files/publications/fact-sheet-implementing-phishing-resistant-mfa-508c.pdf) and [mobile guidance](https://www.cisa.gov/sites/default/files/2024-12/guidance-mobile-communications-best-practices.pdf) | FIDO/WebAuthn is the phishing-resistant default; number matching as a stopgap; move away from SMS MFA |

Note on rotation: NIST's "no periodic changes" applies to **human passwords**. Machine secrets and keys still get a cryptoperiod (NIST 800-57) and scheduled rotation ([chapter 06](06-secrets-and-keys.md#rotation)), and every secret is rotated when someone who could read it leaves.

## In this repo

- [`templates/access-register.md`](../templates/access-register.md): the inventory every runbook above reads from.
- [`templates/offboarding-checklist.md`](../templates/offboarding-checklist.md): runbook 2 as a checklist to copy per person.
- [`scripts/env-audit.mjs`](../scripts/env-audit.mjs): checks a repository for plaintext secret handling. It flags committed `.env` files (examples allowed), a `.gitignore` that doesn't ignore `.env`, example env files with real-looking values, and provider-key-shaped strings in Markdown, then suggests `op run`, `infisical run`, `doppler run` and `dotenvx run`. Tests in [`scripts/test/env-audit.test.mjs`](../scripts/test/env-audit.test.mjs) build their fixtures at run time so no key-shaped string is committed. Run it with `node scripts/env-audit.mjs [dir]`; it is a heuristic next to gitleaks, not a replacement.
- [Operations](operations.md): the per-secret inventory and rotation runbooks for the example stack.

## Common mistakes

- The TOTP seed for the registrar or the cloud root account on the founder's personal phone, with no copy anywhere.
- A secret pasted in Slack "just this once", then deleted but never rotated.
- Offboarding that removes the person from chat and email but leaves their GitHub tokens, Vercel membership and the shared admin password unchanged.
- Production accounts created on the agency's or a freelancer's personal email, discovered at handover.
- One hardware key per person and no spare, so a lost key means support-desk account recovery.
- Recovery codes stored only inside the password manager whose admin account they recover.
- Shared or service credentials saved in a browser profile that syncs to a personal account (Okta, above).
- The agent given the production `.env` "so the tests pass".
- Two password managers in use, so nobody knows which one is current.
- Platform secrets left as readable ("non-sensitive") variables (Vercel, above).

## Checklist

- [ ] Access register exists, lists every account and secret with owner, backup owner, storage, 2FA type, recovery location, rotation date and who has access
- [ ] Every person has their own account on every provider that supports teams; shared logins are the exception and are in the register
- [ ] All provider accounts are owned by company addresses on your domain, reachable by at least two people
- [ ] 2FA enforced at org level on GitHub, Cloudflare, Vercel, Supabase, Workspace or Microsoft 365
- [ ] Admins and root accounts use two hardware keys or passkeys per person; no SMS where anything better exists
- [ ] TOTP seeds and passkeys for shared accounts live in the team password manager, never on one person's phone
- [ ] Recovery codes stored in the break-glass vault and an offline copy
- [ ] One team password manager, E2E encrypted, at least two admins
- [ ] Production machine secrets only in platform stores (write-only) or a secret manager; CI uses OIDC where possible
- [ ] Nobody shares secrets in chat, email or tickets; expiring links or vault sharing instead; anything pasted was rotated
- [ ] Onboarding and offboarding runbooks written; offboarding tested to finish within an hour, including rotation
- [ ] Break-glass vault with two named holders, tested yearly
- [ ] Bus-factor letter and successor named; billing has a second payment method or person
- [ ] Client projects: client owns the accounts; handover rotates every secret you saw
- [ ] AI agents get scoped, short-lived dev credentials via runtime injection; `.env` denied in agent settings; no secrets in prompts or MCP configs
- [ ] `node scripts/env-audit.mjs` and gitleaks pass

---

[Contents](../README.md#contents) · [Legal contracts for builders →](29-legal-contracts-for-builders.md)
