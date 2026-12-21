# Privacy-by-default settings for common providers

Settings to check when you add a provider, each from the provider's own docs (checked 2026-12-22). Defaults change: confirm in the linked page. Every provider you add also goes into [`security/data-inventory.json`](../security/data-inventory.json) and your privacy policy. Not legal advice. No affiliation with any provider named here.

## Analytics

- **Plausible:** no cookies, no persistent identifiers; raw IP and user agent are never stored; visitors are counted with a hash salted daily, and the salt is deleted every 24 hours; data stays in the EU ([data policy](https://plausible.io/data-policy)). Nothing to change.
- **Cloudflare Web Analytics:** does not collect visitors' personal data ([about](https://developers.cloudflare.com/web-analytics/about/)). On proxied sites automatic setup is **on by default**: list it in your inventory and CSP (`static.cloudflareinsights.com`, `cloudflareinsights.com`), or switch it off under Web Analytics > Manage site ([get started](https://developers.cloudflare.com/web-analytics/get-started/), [FAQ](https://developers.cloudflare.com/web-analytics/faq/)).
- **Vercel Web Analytics:** no third-party cookies; visitors identified by a request hash discarded after 24 hours. URLs and query strings are stored, so redact personal data with `beforeSend` ([privacy](https://vercel.com/docs/analytics/privacy-policy)).
- **Google Analytics 4** (needs consent in the EU; use cookieless analytics if you can):
  - Consent Mode default denied for `ad_storage`, `ad_user_data`, `ad_personalization`, `analytics_storage` ([consent guide](https://developers.google.com/tag-platform/security/guides/consent)).
  - Admin > Data Settings > Data Retention: choose 2 months ([help](https://support.google.com/analytics/answer/7667196)).
  - Turn off Google signals ([help](https://support.google.com/analytics/answer/9445345)) and granular location and device data, which is **on by default** ([help](https://support.google.com/analytics/answer/12017362)).
  - Data streams > Redact data: email redaction is on for new properties only; add query parameters such as `token` and `email` ([help](https://support.google.com/analytics/answer/13544947)).
- **PostHog:** several defaults are not privacy-friendly ([config](https://posthog.com/docs/libraries/js/1.x.x.md), [data collection](https://posthog.com/docs/privacy/data-collection), [replay privacy](https://posthog.com/docs/session-replay/privacy)):
  - `persistence` defaults to cookie + localStorage: use `cookieless_mode: 'always'` (enable cookieless tracking in project settings first) or `'on_reject'`.
  - `opt_out_capturing_by_default: true` until consent; `mask_all_text: true`, `mask_all_element_attributes: true`; `respect_dnt` defaults to false.
  - Disable IP capture in project settings (off by default on EU Cloud only); the old `ip` option no longer works. Use EU Cloud (`eu.i.posthog.com`).
  - Session replay masks inputs but not text: set `maskTextSelector: "*"`.

## Payments: Stripe

- Use Checkout or Elements so card data goes straight to Stripe and never through your server ([security guide](https://docs.stripe.com/security/guide)).
- Stripe.js sends fraud signals (device and activity data) to `m.stripe.com`; Stripe recommends loading it on every page. Privacy-friendlier: load it only on checkout pages. Disabling signals (`loadStripe.setLoadParameters({advancedFraudSignals: false})` from `@stripe/stripe-js/pure`) raises fraud risk ([fraud signals](https://docs.stripe.com/disputes/prevention/advanced-fraud-detection)).
- Never put sensitive data in `metadata` ([metadata](https://docs.stripe.com/metadata)).

## Email

- **Resend:** open and click tracking are off by default; keep them off for transactional mail ([tracking](https://resend.com/docs/dashboard/domains/tracking)). Region defaults to `us-east-1`; pick `eu-west-1` when you create the domain if your users are in the EU ([create domain](https://resend.com/docs/api-reference/domains/create-domain)).
- **Postmark:** `TrackLinks` defaults to `None` ([links](https://postmarkapp.com/developer/user-guide/tracking-links)); set `TrackOpens: false` explicitly on the server ([server API](https://postmarkapp.com/developer/api/server-api)). Message content is kept 45 days by default; paid plans can shorten it to 7 ([retention](https://postmarkapp.com/support/article/how-does-the-retention-add-on-work)). Never email secrets or long-lived links.

## Error tracking: Sentry

- `sendDefaultPii` is deprecated in the JavaScript SDK; the new `dataCollection` option sends the user's IP, cookies, headers, bodies and query strings **by default**. Set `dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false }` and strip the rest in `beforeSend` ([options](https://docs.sentry.io/platforms/javascript/configuration/options/), [data collected](https://docs.sentry.io/platforms/javascript/data-management/data-collected/)).
- Keep server-side data scrubbing on and turn on the project setting that stops IP addresses being stored ([scrubbing](https://docs.sentry.io/security-legal-pii/scrubbing/server-side-scrubbing/)).
- Session Replay masks all text and inputs and blocks media by default ([replay privacy](https://docs.sentry.io/platforms/javascript/session-replay/privacy/)).
- Choose the EU data region when you create the organisation: it cannot be changed later ([data storage location](https://docs.sentry.io/organization/data-storage-location/)).

## Database: Supabase

- The project region is permanent; pick a specific EU region rather than the generic "Europe" option, which may land outside the EU ([regions](https://supabase.com/docs/guides/platform/regions)).

---

[Privacy by design (ch. 10)](10-privacy-and-gdpr.md) · [Contents](../README.md#contents)
