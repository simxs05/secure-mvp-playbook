# Privacy-by-default settings for common providers

**Independence:** this playbook has no affiliation, sponsorship or referral deal with any provider named here, and every link is a plain vendor URL. See [DISCLOSURE.md](../DISCLOSURE.md).

A practical guide to the third-party services a small product usually adds, and how to set each one up so it collects as little personal data as possible. Every fact below was checked in the provider's own documentation, pricing or legal pages on **2026-12-22**. Anything that could not be confirmed there was left out, so a blank cell means "not verified", not "no". Prices are list prices on that date, exclusive of VAT, and change often: open the linked page before you decide.

Not legal advice. Every provider you add also goes into [`security/data-inventory.json`](../security/data-inventory.json), your record of processing and your privacy policy ([chapter 10](10-privacy-and-gdpr.md), [chapter 17](17-privacy-policy-and-terms.md)).

## How to read this guide

- **Privacy default** is what happens if you paste the snippet and change nothing.
- **EU hosting** means the provider documents an EU storage or processing region you can choose. "EU company" alone is not EU hosting.
- **DPA** means a data processing agreement is published or offered. **SCCs** (Standard Contractual Clauses) are named only where the DPA names them. Many US providers rely on the EU-US Data Privacy Framework (DPF) first and SCCs as a fallback.
- **Region choices are often permanent.** Sentry, Supabase, Mixpanel, Umami Cloud, Neon, Firestore, Cloudflare D1 and R2, Axiom datasets and OpenAI projects all fix the region at creation. Decide before you sign up.
- For each category: what leaks and how, a comparison table, per-provider settings, and a recommendation by need. The [minimum privacy-safe stack](#minimum-privacy-safe-stack) is at the end.

## Contents

1. [Web analytics](#1-web-analytics)
2. [Product analytics and session replay](#2-product-analytics-and-session-replay)
3. [Error tracking, logs and APM](#3-error-tracking-logs-and-apm)
4. [Transactional email](#4-transactional-email)
5. [Newsletters](#5-newsletters)
6. [Payments](#6-payments)
7. [Authentication](#7-authentication)
8. [Databases, BaaS and regions](#8-databases-baas-and-regions)
9. [Support, chat, forms and CAPTCHA](#9-support-chat-forms-and-captcha)
10. [Fonts, CDNs and embeds](#10-fonts-cdns-and-embeds)
11. [AI APIs](#11-ai-apis)
12. [Minimum privacy-safe stack](#minimum-privacy-safe-stack)

---

## 1. Web analytics

**What leaks and how**

- **IP address and user agent** on every page view. Stored raw, they identify a person or household.
- **Persistent identifiers** in cookies or `localStorage` let a visitor be recognised across days. Under ePrivacy rules that needs consent.
- **URLs and query strings** carry personal data more often than you think: `?email=`, password reset tokens, search terms, order IDs.
- **Referrers and UTM tags** reveal where someone came from, sometimes a private link.
- **Cross-site linking**: ad-network analytics can join your visitors to profiles held elsewhere.

**Comparison**

| Provider | Privacy default | EU hosting | DPA / SCCs | Cookieless | Open source / self-host | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [Plausible](https://plausible.io/data-policy) | No cookies, raw IP and UA never stored, daily salt deleted | Yes, EU only | DPA | Yes | Yes | 30-day trial | $9/mo ([pricing](https://plausible.io/#pricing)) |
| [Fathom](https://usefathom.com/legal/compliance) | No tracking cookies, daily rotating salt | EU visitors' IP stripped in the EU, anonymised data stored in the US | DPA | Yes | | 7-day trial | $15/mo ([pricing](https://usefathom.com/pricing)) |
| [Simple Analytics](https://docs.simpleanalytics.com/what-we-collect) | No cookies, no localStorage, no fingerprinting, IP dropped | Yes (Netherlands) | DPA | Yes | | Hobby: 5 sites, 1 month history | €20/mo ([pricing](https://www.simpleanalytics.com/pricing)) |
| [Pirsch](https://pirsch.io/privacy) | No cookies, IP not persisted, ID rotates daily | Yes (Hetzner, Germany) | DPA, SCCs for third-country processors | Yes | Self-host on Enterprise only | 30-day trial | $6/mo ([pricing](https://pirsch.io/pricing)) |
| [Umami](https://docs.umami.is/docs/faq) | Tracker uses no cookies | Cloud: EU or US, chosen at signup | DPA | Yes | Yes (MIT) | Hobby: 100k events/mo | $20/mo ([pricing](https://umami.is/pricing)) |
| [Matomo](https://matomo.org/pricing/) | Cookies on unless disabled | Cloud in Frankfurt | Cloud DPA | Yes (`disableCookies`) | Yes (On-Premise free) | Trial (Cloud) | Cloud from 29/mo for 50k hits ([pricing](https://matomo.org/pricing/)) |
| [PostHog](https://posthog.com/docs/privacy/data-collection) | Cookie + localStorage unless cookieless mode | EU Cloud (Frankfurt) | DPA | Yes (`cookieless_mode`) | Yes (MIT, unsupported) | 1M events/mo | Pay as you go ([pricing](https://posthog.com/pricing)) |
| [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/about/) | No cookies or storage, IP discarded at the edge | | | Yes | | Free | Free |
| [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy) | No third-party cookies, request hash discarded after 24h | | | Yes | | Hobby: 50k events/mo | Pro: $0.03 per 1k events ([pricing](https://vercel.com/docs/analytics/limits-and-pricing)) |
| [Google Analytics 4](https://support.google.com/analytics/answer/2763052) | Cookies; Google signals and granular location available | | | No | | Free | Free |
| [Microsoft Clarity](https://learn.microsoft.com/en-us/clarity/faq) | First-party cookie, session recordings, heatmaps | | | Cookies can be turned off | | Free | Free |

**Per-provider settings**

- **Plausible:** nothing to change. Visitors are counted with a hash of a daily salt, the domain, IP and user agent; the salt is deleted every 24 hours and visitor data does not leave the EU ([data policy](https://plausible.io/data-policy)).
- **Fathom:** EU isolation is included on every plan: EU visitors are routed to EU servers and the IP is stripped there before anonymised data is stored in the US ([EU isolation](https://usefathom.com/features/eu-isolation)).
- **Simple Analytics:** nothing to change; unique visits are inferred from the referrer hostname, not from an identifier ([what we collect](https://docs.simpleanalytics.com/what-we-collect)).
- **Pirsch:** nothing to change; the visitor ID is a hash of IP, user agent, date and salt, so nobody is recognised for more than a day ([privacy](https://pirsch.io/privacy)).
- **Umami Cloud:** pick the EU region at signup; it is read-only afterwards. Retention is 6 months on Hobby, 2 years on Pro ([cloud FAQ](https://docs.umami.is/docs/cloud/faq)). Self-hosting keeps everything on your own server.
- **Matomo:** add `_paq.push(['disableCookies'])` before `trackPageView` ([FAQ](https://matomo.org/faq/general/faq_157/)). For a no-consent setup Matomo also asks you to anonymise IPs by at least 2 to 3 bytes, anonymise the referrer, leave User ID off, exclude ecommerce order IDs and add the opt-out form ([no-consent guide](https://matomo.org/faq/new-to-piwik/how-do-i-use-matomo-analytics-without-consent-or-cookie-banner/)).
- **PostHog** ([data collection](https://posthog.com/docs/privacy/data-collection)):
  - `cookieless_mode: 'always'` (nothing in cookies or storage) with `person_profiles: 'never'`, or `'on_reject'` (nothing stored until the visitor decides). Also switch on Settings > Project > Web analytics > "Enable cookieless tracking", or cookieless events are discarded.
  - Set "IP data capture" off at organisation or project level. EU organisations discard IPs by default; GeoIP enrichment still runs before the IP is dropped.
  - Choose EU Cloud at signup ([GDPR](https://posthog.com/docs/privacy/gdpr-compliance)).
- **Cloudflare Web Analytics:** the beacon uses no cookies, `localStorage`, `sessionStorage` or IndexedDB, and the IP is discarded at the nearest data centre ([RUM beacon](https://developers.cloudflare.com/speed/observatory/rum-beacon/)). Query strings are not logged; raw data is kept 7 days, then aggregated ([FAQ](https://developers.cloudflare.com/web-analytics/faq/)). On proxied sites automatic setup can add the beacon for you: list it in your inventory and CSP (`static.cloudflareinsights.com`, `cloudflareinsights.com`) or switch it off ([get started](https://developers.cloudflare.com/web-analytics/get-started/)).
- **Vercel Web Analytics:** URLs are collected, so strip personal data and tokens from them in `beforeSend` ([privacy](https://vercel.com/docs/analytics/privacy-policy)).
- **Google Analytics 4** (needs consent in the EU; prefer cookieless analytics):
  - Consent mode v2: call `gtag('consent', 'default', {...})` with `ad_storage`, `analytics_storage`, `ad_user_data` and `ad_personalization` set to `'denied'` before `config` ([consent guide](https://developers.google.com/tag-platform/security/guides/consent)).
  - IP: GA4 does not log or store IP addresses, so there is no IP anonymisation setting to change ([IP help](https://support.google.com/analytics/answer/2763052)).
  - Admin > Data retention: pick 2 months (the other standard option is 14) ([retention](https://support.google.com/analytics/answer/7667196)).
  - Turn off Google signals and "granular location and device data collection", which is on by default; both can be turned off per region ([help](https://support.google.com/analytics/answer/12017362)).
  - Data streams > Redact data: add query parameters such as `token` and `email` ([redaction](https://support.google.com/analytics/answer/13544947)).
- **Microsoft Clarity (why it is risky):** it records sessions and heatmaps of real visitors, sets a first-party cookie per user, derives geolocation from the IP, and keeps recordings 30 days (favourites up to 9 months) ([FAQ](https://learn.microsoft.com/en-us/clarity/faq)). Since 2025-10-31 Clarity enforces consent signals for EEA, UK and Swiss visitors; to start with cookies off, go to Settings > Setup and turn cookies off ([consent mode](https://learn.microsoft.com/en-us/clarity/setup-and-installation/consent-mode)). The default masking mode is Balanced, which masks only content it judges sensitive; choose **Strict** to mask all text, and use `data-clarity-mask` on anything personal ([masking](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-masking)). If you only need traffic numbers, a cookieless tool removes all of this.

**Recommendation by need**

- **EU-only:** Plausible, Simple Analytics or Pirsch (stored in the EU by default); Umami Cloud with the EU region.
- **Cheapest:** Cloudflare Web Analytics (free); Umami or Simple Analytics free tiers for small sites.
- **Self-host:** Umami (MIT) or Matomo On-Premise; Plausible is also open source.
- **Most private:** Plausible, Simple Analytics or Pirsch with no changes, or Cloudflare Web Analytics. Avoid GA4 and Clarity unless you run a consent banner anyway.

## 2. Product analytics and session replay

**What leaks and how**

- **Session replay records the screen.** Unless masked, it captures names, emails, addresses, messages and anything typed into forms.
- **Autocapture** collects element text and attributes, which can include personal data.
- **Identify calls** attach your user ID and email to every event, so "anonymous" analytics becomes a profile.
- **IP-based geolocation** is derived even when the IP itself is dropped later.

**Comparison**

| Provider | Replay masking default | EU hosting | IP setting | Self-host | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- | --- |
| [PostHog](https://posthog.com/docs/session-replay/privacy) | Inputs masked, text not masked (web) | EU Cloud | IP capture setting, off by default for EU orgs | Yes (MIT) | 1M events, 5,000 recordings/mo | Pay as you go ([pricing](https://posthog.com/pricing)) |
| [Mixpanel](https://docs.mixpanel.com/docs/session-replay/session-replay-privacy-controls) | All text and inputs masked, images and videos blocked | EU Data Residency (at project creation) | `ip: false` | | 1M events, 10k replays/mo | $50/mo ([pricing](https://mixpanel.com/pricing/)) |
| [Amplitude](https://amplitude.com/docs/session-replay/manage-privacy-settings-for-session-replay) | Medium: form fields and inputs masked | EU server zone | IP can be turned off in the SDK | | 2M events, 10k replays/mo | Plus from $0 (card required) ([pricing](https://amplitude.com/pricing)) |
| [Hotjar / Contentsquare](https://contentsquare.com/pricing/) | Keyboard input suppressed by default | AWS Ireland or Virginia, customer chooses | | | 200k sessions/mo, replays on 5% | $39/mo billed yearly ([pricing](https://contentsquare.com/pricing/)) |
| [LogRocket](https://docs.logrocket.com/reference/dom) | Inputs and text **not** masked; passwords never recorded | | `shouldCaptureIP` defaults to true | Self-hosted option | 1,000 sessions/mo | $83/mo billed annually ([pricing](https://logrocket.com/pricing)) |

**Per-provider settings**

- **PostHog:** replay masks inputs by default but not text: set `maskTextSelector: "*"`, add `ph-no-capture` to sensitive elements, or turn on the project's "Total privacy" setting. React Native and Flutter mask text and images by default ([replay privacy](https://posthog.com/docs/session-replay/privacy)). Use the cookieless and IP settings from [section 1](#1-web-analytics).
- **Mixpanel:**
  - Pick "EU Data Residency" when you create the project (cannot be migrated later) and send to `api-eu.mixpanel.com` ([EU residency](https://docs.mixpanel.com/docs/privacy/eu-residency)).
  - JS SDK: `ip: false`, `opt_out_tracking_by_default: true` until consent, `persistence: 'localStorage'`. Autocapture records that an input happened but not its content, and `capture_text_content` is false by default; add `.mp-no-track` to sensitive elements ([JS SDK](https://docs.mixpanel.com/docs/tracking-methods/sdks/javascript)).
  - Replay already masks all text and inputs; keep `record_mask_all_text` and `record_mask_all_inputs` true and use `record_block_selector` for extra areas ([replay privacy](https://docs.mixpanel.com/docs/session-replay/session-replay-privacy-controls)).
- **Amplitude:**
  - Switch the session replay privacy level from Medium to **Conservative** (all text and inputs) under Settings > Organizational Settings > Session Replay Settings. Attribute values such as `alt`, `placeholder` and `value` are not masked; use `.amp-block` or `data-amp-mask` ([replay privacy](https://amplitude.com/docs/session-replay/manage-privacy-settings-for-session-replay)).
  - EU projects: set `serverZone: "EU"` ([replay SDK](https://amplitude.com/docs/sdks/session-replay/session-replay-standalone-sdk)).
  - Turn off IP collection in the SDK so Amplitude never receives it ([IP and location](https://amplitude.com/docs/data/understand-ip-address-and-location)).
- **Hotjar / Contentsquare:** keyboard input is suppressed by default and appears only if you allow it ([Hotjar](https://help.hotjar.com/hc/en-us/articles/36819990621073-Processing-Personal-Data-in-Hotjar)); keep it that way. Choose the Ireland region ([subprocessors](https://contentsquare.com/privacy-center/subprocessors/)).
- **LogRocket** (least private default in this list):
  - Set `dom: { inputSanitizer: true, textSanitizer: true }` ([DOM options](https://docs.logrocket.com/reference/dom)).
  - Add `data-private` to elements to redact, or `data-private="delete"` to drop them from playback (same page).
  - Set `shouldCaptureIP: false` ([IP](https://docs.logrocket.com/reference/shouldcaptureip)).

**Recommendation by need**

- **EU-only:** PostHog EU Cloud or Mixpanel with EU Data Residency.
- **Cheapest:** PostHog or Mixpanel free tiers cover most early products.
- **Self-host:** PostHog (open source, unsupported).
- **Most private:** Mixpanel replay (everything masked by default) or PostHog with `maskTextSelector: "*"` and cookieless mode. Record replays only on screens you are debugging, never on account, billing or message pages.

## 3. Error tracking, logs and APM

**What leaks and how**

- **Request context**: headers, cookies, IP, query strings and request bodies get attached to error events, including session cookies and tokens.
- **Local variables and breadcrumbs** capture whatever the code was handling: emails, addresses, message text.
- **Logs** are written by developers who rarely think about personal data; a `console.log(user)` ships a profile to your log vendor.
- **Session replay** in RUM tools records screens, as in section 2.

**Comparison**

| Provider | PII default | EU region | DPA / SCCs | Self-host | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- | --- |
| [Sentry](https://docs.sentry.io/platforms/javascript/data-management/data-collected/) | SDK sends headers, cookies, IP, query strings, request bodies; server-side scrubbing on | Frankfurt (choose at creation) | DPA, SCCs as fallback to DPF | Yes (FSL licence) | Developer: 1 user, 5k errors | $29/mo, $26 annual ([pricing](https://sentry.io/pricing/)) |
| [Bugsnag](https://docs.bugsnag.com/platforms/javascript/configuration-options/) | Keys containing "password" redacted | No (US data centres) | DPA with SCCs | On-premise version | 7.5k events/mo, 7 days | |
| [Better Stack](https://betterstack.com/changelog/advanced-data-options-for-everyone/) | | Germany (per source) or your own S3 bucket | DPA, SCCs as fallback to DPF | | 3 GB logs, 3 days | Europe "Nano" $25/mo billed yearly ([pricing](https://betterstack.com/pricing)) |
| [Axiom](https://axiom.co/docs/reference/regions) | | EU Central 1 edge (event data stays there) | DPA with 2021 SCCs | | 500 GB/mo ingest, 30 days | $25/mo plus usage ([pricing](https://axiom.co/pricing)) |
| [Datadog](https://docs.datadoghq.com/getting_started/site/) | Replay masks everything by default; log scanning is opt-in | EU1 (Germany) | DPA with SCCs | | 5 hosts, 1-day retention | $15/host/mo annual ([pricing](https://www.datadoghq.com/pricing/)) |

**Per-provider settings**

- **Sentry:**
  - The SDK collects all `dataCollection` categories by default ([data collected](https://docs.sentry.io/platforms/javascript/data-management/data-collected/)). Set `dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false }` and strip anything else in `beforeSend`. `sendDefaultPii` is deprecated; from SDK v11 the `dataCollection` defaults always apply ([options](https://docs.sentry.io/platforms/javascript/configuration/options/)).
  - Server-side data scrubbing is on by default; add your own field names under Security & Privacy > "Additional Sensitive Fields" and turn on the setting that stops IP addresses being stored ([scrubbing](https://docs.sentry.io/security-legal-pii/scrubbing/server-side-scrubbing/)).
  - `dataCollection` does not cover Session Replay; replay masks all text and inputs and blocks media by default ([replay privacy](https://docs.sentry.io/platforms/javascript/session-replay/privacy/)).
  - Pick the EU region at organisation creation; it cannot be changed ([data storage](https://docs.sentry.io/organization/data-storage-location/)). Self-host with Docker Compose ([self-hosted](https://develop.sentry.dev/self-hosted/)).
- **Bugsnag:** only keys containing `password` are redacted by default; extend `redactedKeys` with `email`, `token`, `authorization`, `cookie` and your own field names ([options](https://docs.bugsnag.com/platforms/javascript/configuration-options/)). Data is hosted in US data centres ([security](https://docs.bugsnag.com/security/overview/)).
- **Better Stack:** choose the Germany region when you create each source ([changelog](https://betterstack.com/changelog/advanced-data-options-for-everyone/)). Keep personal data out of log lines at the source.
- **Axiom:** create datasets in the EU Central 1 edge deployment; event data is ingested, stored and queried there, billing and user settings stay in the US, and a dataset's edge cannot be changed later ([regions](https://axiom.co/docs/reference/regions)).
- **Datadog:**
  - Use the EU1 site (`datadoghq.eu`) ([sites](https://docs.datadoghq.com/getting_started/site/)).
  - Session Replay defaults to `mask`; keep `defaultPrivacyLevel: 'mask'` rather than `allow` ([privacy options](https://docs.datadoghq.com/real_user_monitoring/session_replay/browser/privacy_options/)).
  - Sensitive Data Scanner is not on by default: create a scanning group with the predefined rules for emails, card numbers and keys across logs, spans and RUM events ([scanner](https://docs.datadoghq.com/security/sensitive_data_scanner/)).

**Recommendation by need**

- **EU-only:** Sentry EU region, Better Stack Germany, Axiom EU edge, Datadog EU1.
- **Cheapest:** Sentry Developer or Axiom Personal free tiers.
- **Self-host:** Sentry self-hosted.
- **Most private:** Sentry with `dataCollection` turned down and IP storage off. Scrub in code before data leaves your server, whatever the vendor.

## 4. Transactional email

**What leaks and how**

- **Open tracking** embeds a unique pixel that tells the sender when, how often and roughly where a person opened a message.
- **Click tracking** rewrites every link through the provider's domain, including password reset links.
- **Message content** (reset links, personal details) is stored by the provider for days or weeks.
- **Region**: where mail is sent from is not always where logs are kept.

**Comparison**

| Provider | Tracking default | EU region | Content / log retention | DPA / SCCs | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- | --- |
| [Resend](https://resend.com/docs/dashboard/domains/tracking) | Opens and clicks off | Sending from `eu-west-1`; account data and logs stay in the US | 30 days | DPA with SCCs | 3,000/mo, 100/day | $20/mo ([pricing](https://resend.com/pricing)) |
| [Postmark](https://postmarkapp.com/developer/user-guide/tracking-links) | Opens off, links `None` | No EU servers planned ([EU privacy](https://postmarkapp.com/eu-privacy)) | 45 days, 7 to 365 on paid | DPA with SCCs | 100/mo | $15/mo ([pricing](https://postmarkapp.com/pricing)) |
| [Amazon SES](https://docs.aws.amazon.com/ses/latest/dg/configure-custom-open-click-domains.html) | Only if you add open/click events to a configuration set | Frankfurt, Ireland, Paris, Milan, Spain, Stockholm (plus London, Zurich) | | SCCs in the AWS Service Terms | AWS new-customer credits only | $0.10 per 1,000 ([pricing](https://aws.amazon.com/ses/pricing/)) |
| [Mailgun](https://www.mailgun.com/pricing/) | Per domain, override per message | EU or US region | Logs 1 to 30 days by plan | DPA with SCCs | 100/day | $15/mo ([pricing](https://www.mailgun.com/pricing/)) |
| [SendGrid](https://www.twilio.com/docs/sendgrid/ui/account-and-settings/tracking) | Settings > Tracking | EU subuser on Pro and Premier only | | | | |
| [Brevo](https://help.brevo.com/hc/en-us/articles/360001005510-Data-storage-location) | Anonymous tracking option | Yes (France, Germany, Belgium) | | | 300/day | |
| [Loops](https://loops.so/docs/transactional) | Transactional: no open or click tracking | | | | 4,000 sends per 30 days | $49/mo ([pricing](https://loops.so/pricing)) |

**Per-provider settings**

- **Resend:** tracking is off by default for all domains; keep it off ([tracking](https://resend.com/docs/dashboard/domains/tracking)). Choose `eu-west-1` when you create the domain; account data and logs are stored in the US regardless ([regions](https://resend.com/docs/dashboard/domains/regions)).
- **Postmark:** link tracking defaults to `None` ([links](https://postmarkapp.com/developer/user-guide/tracking-links)) and `TrackOpens` defaults to false ([open tracking](https://postmarkapp.com/support/article/803-how-do-i-enable-open-tracking)). Shorten content history from 45 days to 7 on a plan that allows it ([pricing](https://postmarkapp.com/pricing)).
- **Amazon SES:** nothing is tracked unless you publish open or click events from a configuration set; for transactional mail, don't ([custom domains](https://docs.aws.amazon.com/ses/latest/dg/configure-custom-open-click-domains.html)). Use an EU region endpoint ([endpoints](https://docs.aws.amazon.com/general/latest/gr/ses.html)).
- **Mailgun:** create the domain in the EU region ([pricing](https://www.mailgun.com/pricing/)) and send `o:tracking-opens=no` and `o:tracking-clicks=no` per message, which override the domain setting ([sending options](https://documentation.mailgun.com/docs/mailgun/user-manual/sending-messages/pass-sending-options)).
- **SendGrid:** check Settings > Tracking and leave open and click tracking off for transactional mail ([tracking](https://www.twilio.com/docs/sendgrid/ui/account-and-settings/tracking)). EU residency needs an EU subuser, `api.eu.sendgrid.com` and an EU dedicated IP, on Pro or Premier only ([data residency](https://www.twilio.com/docs/sendgrid/data-residency/faq)).
- **Brevo:** turn on anonymous tracking for transactional mail under Settings > Automations > Transactional emails > Tracking, so opens and clicks are counted but not tied to contacts ([anonymous tracking](https://help.brevo.com/hc/en-us/articles/11643306229906-Can-I-anonymize-the-tracking-of-opens-and-clicks-for-my-emails)).
- **Loops:** transactional emails do not track opens or clicks ([transactional](https://loops.so/docs/transactional)). Marketing emails do by default (section 5).

Whatever you use: never email passwords or long-lived links, and keep reset links single-use and short-lived ([chapter 04](04-sessions-and-login.md)).

**Recommendation by need**

- **EU-only:** Amazon SES in an EU region, Mailgun EU, Brevo.
- **Cheapest:** Amazon SES at $0.10 per 1,000; Resend or Brevo free tiers for low volume.
- **Self-host:** not recommended; running your own mail server is a deliverability project, not a privacy shortcut.
- **Most private:** Resend or Postmark (tracking off by default), or SES with no tracking configuration set.

## 5. Newsletters

**What leaks and how**

- **Open pixels** are on by default in most newsletter tools. Brevo, following the French regulator (CNIL), recommends treating pixel tracking as needing consent ([Brevo and the CNIL](https://help.brevo.com/hc/en-us/articles/37114679474706-About-email-tracking-pixels-and-the-CNIL-recommendation-in-Brevo)).
- **Click tracking** builds a per-subscriber interest profile.
- **Single opt-in** lets anyone subscribe someone else's address, and you cannot prove consent. Double opt-in fixes both.

**Comparison**

| Provider | Open tracking default | Double opt-in default | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- |
| [Buttondown](https://docs.buttondown.com/open-tracking) | Off (opt-in) | On for all newsletters | First 100 subscribers | Add-ons from $9/mo ([pricing](https://buttondown.com/pricing)) |
| [Beehiiv](https://www.beehiiv.com/support/article/13081072798743-how-to-enable-double-opt-in-and-smart-nudge) | | Optional setting | 2,500 subscribers | $49/mo annual, $59 monthly ([pricing](https://www.beehiiv.com/pricing)) |
| [Kit](https://help.kit.com/en/articles/2971364-the-all-important-double-opt-in) | On (1px image) | On | 10,000 subscribers | $33/mo ([pricing](https://kit.com/pricing)) |
| [Mailchimp](https://mailchimp.com/help/about-open-tracking/) | On, except plain-text | **Single** opt-in | 250 contacts | €14/mo ([pricing](https://mailchimp.com/pricing/marketing/)) |
| [Brevo](https://help.brevo.com/hc/en-us/articles/11643306229906-Can-I-anonymize-the-tracking-of-opens-and-clicks-for-my-emails) | Anonymous tracking and per-contact pixel consent available | | 300 emails/day | |
| [Loops](https://loops.so/docs/creating-emails/editor/links) (marketing) | On, can be disabled for all emails | | 1,000 contacts | $49/mo ([pricing](https://loops.so/pricing)) |

**Per-provider settings**

- **Buttondown:** nothing to change: open tracking is opt-in ([open tracking](https://docs.buttondown.com/open-tracking)) and double opt-in is required by default ([double opt-in](https://docs.buttondown.com/double-opt-in)).
- **Beehiiv:** turn on Settings > Emails > Preset Emails > "Double Opt-in Email" ([double opt-in](https://www.beehiiv.com/support/article/13081072798743-how-to-enable-double-opt-in-and-smart-nudge)); click tracking can be disabled per post ([branded links FAQ](https://www.beehiiv.com/support/article/35633518133783-custom-domains-and-branded-links-faq)).
- **Kit:** double opt-in is the default; keep it ([double opt-in](https://help.kit.com/en/articles/2971364-the-all-important-double-opt-in)). Opens are tracked with a unique 1px image by default ([open tracking](https://help.kit.com/en/articles/2502687-how-email-open-tracking-works)); disclose it in your privacy policy.
- **Mailchimp:** turn on double opt-in per audience; it only applies to Mailchimp-hosted signup forms ([signup preferences](https://mailchimp.com/help/set-signup-preferences/)). Uncheck "Track opens" ([open tracking](https://mailchimp.com/help/about-open-tracking/)) and "Track clicks"; links on free and some paid accounts may still be redirected ([click tracking](https://mailchimp.com/help/enable-and-view-click-tracking/)).
- **Brevo:** turn on anonymous tracking under Settings > Default settings > Tracking ([anonymous tracking](https://help.brevo.com/hc/en-us/articles/11643306229906-Can-I-anonymize-the-tracking-of-opens-and-clicks-for-my-emails)) and set pixel tracking consent for unknown contacts to No under Settings > Contacts ([pixel consent](https://help.brevo.com/hc/en-us/articles/37114679474706-About-email-tracking-pixels-and-the-CNIL-recommendation-in-Brevo)).
- **Loops:** disable opens and link tracking for all emails in Settings > Sending ([links](https://loops.so/docs/creating-emails/editor/links)).

**Recommendation by need**

- **EU-only:** Brevo (EU-hosted, section 4).
- **Cheapest:** Kit (10,000 subscribers free) or Beehiiv (2,500 free), with the tracking caveats above.
- **Self-host:** none in this list.
- **Most private:** Buttondown (no open tracking, double opt-in by default).

---

[Privacy by design (ch. 10)](10-privacy-and-gdpr.md) · [Contents](../README.md#contents)
