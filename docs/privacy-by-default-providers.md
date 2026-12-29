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
- **Umami and IP addresses:** visitors are counted with a hash that includes the IP address and a salt that rotates monthly by default ([metric definitions](https://docs.umami.is/docs/metric-definitions), checked 2026-12-29).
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

## 6. Payments

**What leaks and how**

- **Card data** passing through your server puts you in PCI scope and creates a breach target. Hosted fields or hosted checkout avoid it.
- **Fraud signals**: payment scripts collect device and behaviour data (mouse activity, time on page) on every page where they load.
- **Metadata** you attach to payments is stored by the processor and copied into webhooks and dashboards.
- **Merchant of record (MoR) vs processor**: with a processor (Stripe, Mollie) you are the seller and handle tax and customer data. With an MoR (Paddle) the MoR is the seller to your customer, handles sales tax and holds the buyer relationship, which changes who the controller is for checkout data.

**Comparison**

| Provider | Role | DPA / SCCs | Fraud-signal control | Fee (2026-12-22) |
| --- | --- | --- | --- | --- |
| [Stripe](https://stripe.com/legal/dpa) | Processor (MoR via Managed Payments) | DPA with SCCs and UK addendum | `advancedFraudSignals=false` | Standard EEA cards 1.5% + €0.25 ([pricing](https://stripe.com/ie/pricing)) |
| [Paddle](https://www.paddle.com/legal/data-processing-addendum) | Merchant of record | DPA with SCCs and UK addendum | | 5% + 50¢ per transaction ([pricing](https://www.paddle.com/pricing)) |
| [Lemon Squeezy](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy) | Merchant of record, **closed to new sign-ups, shutting down 2027-03-31** | | | 5% + 50¢ ([pricing](https://www.lemonsqueezy.com/pricing)) |
| [Mollie](https://www.mollie.com/privacy) | Processor (Amsterdam); controller for most services per its privacy policy | Privacy policy mentions SCCs for transfers | | EEA consumer cards 1.80% + €0.25 ([pricing](https://www.mollie.com/pricing)) |

**Per-provider settings**

- **Stripe:**
  - Use Checkout or Elements so card data never touches your server ([security guide](https://docs.stripe.com/security/guide)).
  - Stripe.js sends device and activity signals to `m.stripe.com`; Stripe says they are never used for advertising. Stripe recommends loading Stripe.js on every page; the privacy-friendlier choice is to load it only on checkout pages. To turn signals off, add `?advancedFraudSignals=false` to the script URL or use the `pure` export of `@stripe/stripe-js` with `setLoadParameters`. Collection continues on Stripe-hosted pages such as Checkout, and turning it off raises card-testing risk ([fraud signals](https://docs.stripe.com/disputes/prevention/advanced-fraud-detection)).
  - Never put sensitive data in `metadata`; it is included in webhook events ([metadata](https://docs.stripe.com/metadata)).
  - Stripe Managed Payments makes Stripe the merchant of record for digital products, with Checkout and Payment Links only ([Managed Payments](https://docs.stripe.com/payments/managed-payments)).
- **Paddle:** under its DPA you are the controller and Paddle the processor for the data you send it ([DPA](https://www.paddle.com/legal/data-processing-addendum)). Send only what checkout needs.
- **Lemon Squeezy:** do not start a new integration; it closes on 2027-03-31 ([announcement](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy)).
- **Mollie:** its privacy policy says data may be processed outside the EEA by third parties under SCCs ([privacy](https://www.mollie.com/privacy)); list it as an independent controller in your policy for payment data.

**Recommendation by need**

- **EU-only:** Mollie is EU-based, but EU-only processing is not confirmed on its pages.
- **Cheapest:** Stripe or Mollie (processor fees), if you can handle VAT yourself.
- **Self-host:** not applicable.
- **Most private:** a processor with hosted checkout, Stripe.js loaded only on checkout pages, and no personal data in metadata. Choose an MoR (Paddle, Stripe Managed Payments) when tax handling matters more than owning the customer relationship.

## 7. Authentication

**What leaks and how**

- The auth provider holds **emails, password hashes, sessions, IPs and device data** for every user. Its region is your users' region.
- **Social login** shares data with Google, Apple or GitHub and tells them which apps your user signs into.
- **Hosted login pages** run the provider's scripts and cookies on your sign-in flow.

**Comparison**

| Provider | EU hosting | DPA / SCCs | Open source / self-host | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- |
| [Supabase Auth](https://supabase.com/pricing) | Yes (your project's region, section 8) | DPA with SCCs | Yes | 50,000 MAU | $25/mo ([pricing](https://supabase.com/pricing)) |
| [Clerk](https://clerk.com/security) | **No**: no region selection, US-hosted, DPF | DPA | | 50,000 monthly retained users | $25/mo, $20 annual ([pricing](https://clerk.com/pricing)) |
| [Auth0](https://auth0.com/docs/get-started/auth0-overview/create-tenants) | EU tenant region | | | 25,000 MAU | $35/mo B2C ([pricing](https://auth0.com/pricing)) |
| [WorkOS](https://workos.com/legal/dpa) | No EU region named; DPA permits US transfers | DPA with SCCs | | AuthKit up to 1M MAU | SSO $125 per connection ([pricing](https://workos.com/pricing)) |
| [Better Auth](https://www.better-auth.com/docs/introduction) | Wherever you host it | Not needed for the library | Yes (MIT) | Free | Free |
| [Cloudflare Access](https://www.cloudflare.com/plans/zero-trust-services/) | | DPA with SCCs, takes effect once you agree to it | | 50 users | $7/user/mo ([plans](https://www.cloudflare.com/plans/zero-trust-services/)) |

**Per-provider settings**

- **Supabase Auth:** lives in the same project as your database, so pick an EU region when you create the project ([regions](https://supabase.com/docs/guides/platform/regions)). Accepting the terms counts as signing the SCCs ([DPA](https://supabase.com/legal/dpa)).
- **Clerk:** EU data goes to the US under the Data Privacy Framework and there is no region option ([security](https://clerk.com/security)). State that in your policy, or pick a provider with EU hosting.
- **Auth0:** choose the EU region when you create the tenant ([create tenants](https://auth0.com/docs/get-started/auth0-overview/create-tenants)).
- **WorkOS:** the DPA includes EU SCCs plus UK and Swiss terms and permits transfers to the US ([DPA](https://workos.com/legal/dpa)).
- **Better Auth:** an open-source TypeScript library; "your auth lives in your codebase" ([intro](https://www.better-auth.com/docs/introduction), [GitHub](https://github.com/better-auth/better-auth)). Privacy then depends on where your database runs.
- **Cloudflare Access:** for internal tools and admin panels; accept the DPA in the dashboard, as it does not apply automatically ([DPA](https://www.cloudflare.com/cloudflare-customer-dpa/)).

**Recommendation by need**

- **EU-only:** Supabase Auth in an EU region, Auth0 EU tenant, or Better Auth on an EU database.
- **Cheapest:** Supabase Auth (50,000 MAU free), WorkOS AuthKit (1M MAU free), Better Auth (free).
- **Self-host:** Better Auth, or self-hosted Supabase.
- **Most private:** Better Auth or Supabase Auth with email login and no social providers; Cloudflare Access for admin panels.

## 8. Databases, BaaS and regions

**What leaks and how**

- The **region** decides which laws apply and whether you make an international transfer. Most providers fix it at creation.
- **Serverless functions** often default to a US region, so data stored in the EU is still processed in the US on every request.
- **Backups and read replicas** can live in other regions.

**Comparison**

| Provider | EU regions | Region changeable later | DPA / SCCs | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- |
| [Supabase](https://supabase.com/docs/guides/platform/regions) | Ireland, Paris, Frankfurt, Stockholm (London, Zurich outside the EU) | No | DPA with SCCs | 500 MB, 2 projects | $25/mo ([pricing](https://supabase.com/pricing)) |
| [Neon](https://neon.com/docs/introduction/regions) | Frankfurt (all products), London | No | Under Databricks terms | 100 projects, 1 GB each | Pay as you go, no minimum ([pricing](https://neon.com/pricing)) |
| [PlanetScale](https://planetscale.com/pricing) | AWS Frankfurt, Ireland, London; Azure; GCP | | DPA with SCCs | None | Postgres $5/mo ([pricing](https://planetscale.com/pricing)) |
| [Turso](https://turso.tech/blog/turso-cloud-now-runs-in-singapore-and-frankfurt) | Dublin, Frankfurt, Stockholm | | | 100 DBs, 5 GB | $4.99/mo billed yearly ([pricing](https://turso.tech/pricing)) |
| [Cloudflare D1](https://developers.cloudflare.com/d1/configuration/data-location/) | `eu` jurisdiction | No (set at creation) | Cloudflare DPA | 5 GB, 10 DBs | Workers Paid $5/mo ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)) |
| [Cloudflare R2](https://developers.cloudflare.com/r2/reference/data-location/) | `eu` jurisdiction | No | Cloudflare DPA | 10 GB-month | Usage-based ([pricing](https://developers.cloudflare.com/r2/pricing/)) |
| [Vercel Functions](https://vercel.com/docs/functions/configuring-functions/region) | Any EU region code, e.g. `cdg1` | Yes | DPA with SCCs (Pro and Enterprise) | Hobby: 1 region | |
| [Firebase](https://firebase.google.com/docs/firestore/locations) | `eur3` multi-region and single EU regions | No | | Spark plan | Pay as you go ([pricing](https://firebase.google.com/pricing)) |

**Per-provider settings**

- **Supabase:** pick a named EU region; "once you select a region for your project, you cannot change it" ([regions](https://supabase.com/docs/guides/platform/regions)).
- **Neon:** create the project in `aws-eu-central-1` (Frankfurt); moving means a new project and a migration ([regions](https://neon.com/docs/introduction/regions)).
- **PlanetScale:** choose an EU region; listed prices are for `us-east-1` ([pricing](https://planetscale.com/pricing)).
- **Turso:** create databases in an EU location such as `aws-eu-central-1` ([announcement](https://turso.tech/blog/turso-cloud-now-runs-in-singapore-and-frankfurt)).
- **Cloudflare D1:** `npx wrangler d1 create <db> --jurisdiction=eu`. Location hints such as `weur` are not guarantees; only the jurisdiction is ([data location](https://developers.cloudflare.com/d1/configuration/data-location/)).
- **Cloudflare R2:** `wrangler r2 bucket create <name> --jurisdiction eu`, and use the `<ACCOUNT_ID>.eu.r2.cloudflarestorage.com` endpoint ([data location](https://developers.cloudflare.com/r2/reference/data-location/)).
- **Vercel:** new projects default to Washington, D.C. (`iad1`). Set an EU region in Settings > Functions > Function Regions or `"regions": ["cdg1"]` in `vercel.json`, next to your database. Routing Middleware runs in all regions regardless ([regions](https://vercel.com/docs/functions/configuring-functions/region)).
- **Firebase:** choose `eur3` or an EU region for Firestore; it cannot be changed ([locations](https://firebase.google.com/docs/firestore/locations)). Google Analytics for Firebase collects by default: set `FIREBASE_ANALYTICS_COLLECTION_ENABLED` to `NO` (iOS) or `firebase_analytics_collection_enabled` to `false` (Android) until consent, and turn off ad personalization signals ([iOS](https://firebase.google.com/docs/analytics/configure-data-collection), [Android](https://firebase.google.com/docs/analytics/android/configure-data-collection)).

**Recommendation by need**

- **EU-only:** Supabase, Neon Frankfurt, D1 or R2 with the `eu` jurisdiction (a guarantee, not a hint).
- **Cheapest:** Supabase, Neon, Turso or D1 free tiers.
- **Self-host:** Postgres on your own EU server; Supabase is open source.
- **Most private:** a database with a guaranteed EU jurisdiction plus functions pinned to the same region.

## 9. Support, chat, forms and CAPTCHA

**What leaks and how**

- **Chat widgets** load on every page, set cookies and often identify visitors before they ever open the chat.
- **Support inboxes** collect the most sensitive free text you will hold: complaints, health or money details, screenshots.
- **Form builders** store submissions with a third party, often in the US.
- **CAPTCHAs** collect IP, browser fingerprints and behaviour; some also feed ad networks' data.

**Comparison: support, chat, forms**

| Provider | EU hosting | DPA | Privacy default | Free tier | Starting price (2026-12-22) |
| --- | --- | --- | --- | --- | --- |
| [Crisp](https://help.crisp.chat/en/article/crisp-eu-gdpr-compliance-status-nhv54c/) | Yes (Netherlands, Germany, Ireland) by default | Sign in the dashboard | 6-month session cookie | 2 seats | $45/mo ([pricing](https://crisp.chat/en/pricing/)) |
| [Intercom](https://www.intercom.com/help/en/articles/6124430-regional-data-hosting) | EU region on Advanced or Expert, new workspaces only | [DPA](https://www.intercom.com/legal/data-processing-agreement) | | None | $19/seat/mo annual ([pricing](https://www.intercom.com/pricing)) |
| [Plain](https://plain.com/docs/product/security) | UK (London) or US | [DPA](https://www.plain.com/legal/dpa) | | 7-day trial | $45/user/mo annual ([pricing](https://www.plain.com/pricing)) |
| [Tally](https://tally.so/help/gdpr) | Form data stored in Europe | [DPA](https://tally.so/help/data-processing-agreement) | | Unlimited forms | €20/mo ([pricing](https://tally.so/pricing)) |
| [Typeform](https://help.typeform.com/hc/en-us/articles/360029581691-What-happens-to-my-data) | US by default; EU on Enterprise and Growth Custom | [DPA](https://www.typeform.com/legal/data-processing-agreement) | | 10 responses/mo | See [pricing](https://www.typeform.com/pricing/) |
| [Formspree](https://formspree.io/security/) | | Relies on SCCs | | 50 submissions/mo | $15/mo ([plans](https://formspree.io/plans)) |

**Comparison: CAPTCHA**

| Provider | Privacy default | EU | Free tier | Paid (2026-12-22) |
| --- | --- | --- | --- | --- |
| [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) | Processes only data strictly necessary for the security function; does not read form entries | | Unlimited challenges | ([plans](https://developers.cloudflare.com/turnstile/plans/)) |
| [Google reCAPTCHA](https://docs.cloud.google.com/recaptcha/docs/compare-tiers) | Google service; badge or notice required | | 10,000 assessments/mo per organisation | $8 flat for up to 100k |
| [hCaptcha](https://www.hcaptcha.com/privacy) | Anti-bot service uses only consent-exempt cookies (vendor statement) | | Basic $0 | Pro $99/mo annual ([pricing](https://www.hcaptcha.com/pricing)) |
| [Friendly Captcha](https://friendlycaptcha.com/free-captcha/) | No cookies or tracking (vendor statement) | Made in Europe | 1,000 requests/mo, non-commercial | €9/mo |

**Per-provider settings**

- **Crisp:** turn on Total Privacy Mode under Settings > Chatbox > Security, so visitors only get a session and cookie when they open the chat ([cookie policy](https://help.crisp.chat/en/article/crisp-cookie-policy-1147xor/)). Shorten the cookie with `CRISP_COOKIE_EXPIRE` (same page). Sign the DPA under Settings > Workspace Settings > Data, Limits & Legal > Contract Agreements ([DPA](https://help.crisp.chat/en/article/where-do-i-find-my-gdpr-data-processing-agreement-dpa-1wfmngo/)).
- **Intercom:** EU hosting must be chosen for a new workspace; existing workspaces cannot be migrated ([regional hosting](https://www.intercom.com/help/en/articles/6124430-regional-data-hosting)).
- **Plain:** pick the UK region (`eu-west-2`) for European customers; note that some subprocessors are in the US ([privacy policy](https://plain.com/legal/privacy-policy)).
- **Tally:** form data is stored in Europe ([GDPR](https://tally.so/help/gdpr)); don't ask for fields you don't need.
- **Typeform:** EU accounts use `api.eu.typeform.com` ([data center](https://www.typeform.com/developers/get-started/responses-data-center/)); on other plans data is in Virginia.
- **Formspree:** acts as a processor under SCCs ([security](https://formspree.io/security/)); prefer your own endpoint for sensitive forms.
- **Turnstile:** free and the privacy-friendliest default here; the optional Pre-Clearance feature issues a cookie, so leave it off unless needed ([Turnstile](https://developers.cloudflare.com/turnstile/), [privacy addendum](https://www.cloudflare.com/turnstile-privacy-policy/)).
- **reCAPTCHA:** if you hide the badge, show "This site is protected by reCAPTCHA." in the flow ([FAQ](https://developers.google.com/recaptcha/docs/faq)). Disclose Google as a recipient in your policy.
- **Friendly Captcha:** the open-source plan (by application) offers EU-only data centres ([plans](https://friendlycaptcha.com/free-captcha/)).

**Recommendation by need**

- **EU-only:** Crisp, Tally, Friendly Captcha.
- **Cheapest:** Crisp free, Tally free, Turnstile free.
- **Self-host:** a plain HTML form posting to your own backend, with Turnstile ([chapter 07](07-forms-and-abuse.md)).
- **Most private:** your own form endpoint plus Turnstile or Friendly Captcha; support by email instead of a chat widget, or Crisp with Total Privacy Mode.

## 10. Fonts, CDNs and embeds

**What leaks and how**

- Every resource loaded from a third-party domain sends the **visitor's IP, user agent and referring page** to that domain, before any consent.
- **Embedded videos and maps** set cookies and load trackers as soon as the page renders.

**The Google Fonts ruling.** On 20 January 2022 the Munich Regional Court (LG München I, case 3 O 17493/20) ordered a website operator to stop passing a visitor's IP address to Google through Google Fonts, to give him information about the processing, and to pay him €100 in damages ([judgment](https://www.gesetze-bayern.de/Content/Document/Y-300-Z-GRURRS-B-2022-N-612)). Google says the Fonts API receives the IP, requested URL and headers, does not set cookies, and that Fonts data is not used for profiles or ads ([Google Fonts privacy FAQ](https://developers.google.com/fonts/faq/privacy)). The court's point was the IP transfer itself. Later mass claims were referred to the EU Court in 2025 and are still open ([chapter 34](34-consumer-law-and-honest-ux.md#popular-claims-checked)); self-hosting avoids the question.

| Embed | Private option | What it does and does not do |
| --- | --- | --- |
| Google Fonts | Self-host the font files | Removes the transfer entirely |
| YouTube | `youtube-nocookie.com` (privacy-enhanced mode) | Embedded views don't personalise the viewer's YouTube experience or ads; ads are non-personalised. Once a viewer clicks through, tracking applies. Google's page does not say no cookies are set ([help](https://support.google.com/youtube/answer/171780)) |
| Vimeo | `?dnt=1` | No new cookies during that session except essential security cookies; cookies from earlier visits are still sent ([help](https://help.vimeo.com/hc/en-us/articles/26080940921361)) |
| Google Maps | Embed API is free but needs an API key ([usage](https://developers.google.com/maps/documentation/embed/usage-and-billing)) | Loads Google on render |
| OpenStreetMap tiles | Public tiles under the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) | Attribution required, no bulk download, no SLA |

**Settings**

- Self-host fonts and scripts and keep your CSP to your own origin ([chapter 05](05-csrf-and-headers.md)).
- Use a click-to-load placeholder (a static thumbnail) for videos and maps, so nothing third-party loads until the visitor asks.
- For a location, a static image of the map with a link out is often enough.

**Recommendation:** self-host everything you can; click-to-load for the rest; `youtube-nocookie.com` and Vimeo `dnt=1` as the minimum when you do embed.

## 11. AI APIs

**What leaks and how**

- **Prompts contain whatever users type**, plus the context you add: names, emails, documents, support threads.
- Providers **retain inputs and outputs** for abuse monitoring, and some free tiers use them for training.
- **Region**: most APIs process globally unless you choose and pay for residency.

**Comparison**

| Provider | Training on API data by default | Retention default | Zero data retention | EU residency |
| --- | --- | --- | --- | --- |
| [OpenAI API](https://developers.openai.com/api/docs/guides/your-data) | No (since 2023-03-01) unless you opt in | Abuse logs up to 30 days | Eligible customers, with approval; not for assistants, files, batches, vector stores | Yes, eligible orgs, set per project at creation, `eu.api.openai.com` ([residency](https://developers.openai.com/api/docs/guides/data-residency)) |
| [Anthropic API](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) | No, for commercial products | Deleted within 30 days ([retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)) | By agreement | No EU option: inference `global` or `us` ([residency](https://platform.claude.com/docs/en/manage-claude/data-residency)) |
| [Google Gemini API](https://aistudio.google.com/docs/terms) | **Unpaid tier: yes**, human review possible; paid: no | Paid: logged for a limited time | | Vertex AI `eu` multi-region endpoint ([residency](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency)) |
| [Mistral](https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training) | Opt-out toggle ("Anonymous improvement data") | | Pay-as-you-go, stateless endpoints, on request ([ZDR](https://docs.mistral.ai/admin/monitor-comply/zero-data-retention)) | |
| [Azure OpenAI](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/openai/data-privacy) | No; not shared with OpenAI | Abuse monitoring, modified monitoring on approval | Modified abuse monitoring | DataZone EU deployments |

**Per-provider settings**

- **OpenAI:** don't opt in to data sharing. For EU users, create a project with Europe data residency (it cannot be changed later; account and usage data are excluded, and EU-region models released on or after 2026-03-05 cost 10% more) ([residency](https://developers.openai.com/api/docs/guides/data-residency)). Apply for zero data retention if eligible; with it, `store` is always treated as false ([your data](https://developers.openai.com/api/docs/guides/your-data)).
- **Anthropic:** commercial API data is not used for training by default and is deleted within 30 days, apart from Files API storage you control and stated exceptions. There is no EU inference option; `inference_geo: "us"` exists for US-only processing ([residency](https://platform.claude.com/docs/en/manage-claude/data-residency)).
- **Google Gemini:** never send user data through the unpaid tier: Google may use it to improve products, and human reviewers may read it. If you make an app available in the EEA, Switzerland or the UK, you may use only paid services ([terms](https://aistudio.google.com/docs/terms)). For residency use Vertex AI with the `eu` endpoint; global endpoints give no guarantee ([Vertex residency](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency)).
- **Mistral:** Admin panel > Privacy > switch off "Anonymous improvement data" for the API ([opt-out](https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training)); you don't need ZDR to opt out of training ([data controls](https://docs.mistral.ai/admin/monitor-comply/privacy-data-controls)).
- **Azure OpenAI / Foundry:** deploy as DataZone EU, so processing stays in EU member states and data at rest in your chosen geography ([data privacy](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/openai/data-privacy)). Approved customers can apply for modified abuse monitoring (check `"ContentLogging": "false"`); Microsoft says it will not be available for models first released on or after 2027-01-15 ([abuse monitoring](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/concepts/abuse-monitoring)).

Whatever the provider: strip identifiers before sending, never put secrets in prompts, and see [chapter 09](09-ai-features.md).

**Recommendation by need**

- **EU-only:** Azure OpenAI DataZone EU, Vertex AI `eu` endpoint, or OpenAI with Europe data residency.
- **Cheapest:** paid tiers only for user data; never a free tier that trains on inputs.
- **Self-host:** an open-weight model on your own EU server.
- **Most private:** zero data retention where you qualify, plus data minimisation in your own code.

## Minimum privacy-safe stack

Prices checked 2026-12-22; see each section for links and caveats.

| Need | Free | Paid |
| --- | --- | --- |
| Web analytics | Cloudflare Web Analytics, or Umami self-hosted | Plausible ($9/mo), Simple Analytics (€20/mo) or Pirsch ($6/mo) |
| Product analytics / replay | PostHog EU Cloud free tier, cookieless, `maskTextSelector: "*"` | Mixpanel EU Data Residency |
| Errors | Sentry Developer, EU region, `dataCollection` turned down | Sentry Team ($29/mo) EU region |
| Transactional email | Resend free tier, tracking off | Amazon SES EU region ($0.10 per 1,000) or Postmark ($15/mo) |
| Newsletter | Buttondown (first 100 subscribers) | Buttondown add-ons, or Brevo with anonymous tracking |
| Payments | Stripe or Mollie (per-transaction fees only), hosted checkout | Paddle as merchant of record |
| Auth | Supabase Auth or Better Auth on an EU database | Supabase Pro ($25/mo) |
| Database | Supabase EU region, or D1 with `--jurisdiction=eu` | Supabase Pro or Workers Paid ($5/mo) |
| Functions | Vercel or Workers pinned to an EU region | Same |
| Forms / CAPTCHA | Own form endpoint + Turnstile; Tally (EU) | Tally Pro (€20/mo), Friendly Captcha (€9/mo) |
| Support chat | Email, or Crisp free with Total Privacy Mode | Crisp Mini ($45/mo) |
| Fonts / embeds | Self-hosted fonts, click-to-load embeds | Same |
| AI | No user data on free tiers | OpenAI EU residency or Azure OpenAI DataZone EU |

## Left out because it could not be verified

These were checked on 2026-12-22 and could not be confirmed on the vendor's own pages, so the guide says nothing about them: Fathom's SCCs; EU data residency for Vercel Web Analytics and Cloudflare Web Analytics; Hotjar's current hosting default; LogRocket EU hosting; Better Stack and Axiom self-hosting; Mailgun's default tracking state; SendGrid pricing; Brevo pricing, DPA text and double opt-in default; Beehiiv open-tracking switch; Kit's in-app tracking switch; Stripe Managed Payments fees; Mollie's merchant DPA and storage location; Auth0's DPA and whether its tenant region can change; WorkOS hosting region; Neon's DPA wording; Turso and Clerk DPA texts; Firebase web consent defaults; the Azure abuse-monitoring retention period; Mistral's API hosting location and default training setting; hCaptcha free-tier limits; Formspree's DPA and data location; Plain EU (as opposed to UK) hosting. If you can source any of these, open a pull request.

---

[Privacy by design (ch. 10)](10-privacy-and-gdpr.md) · [Contents](../README.md#contents)
