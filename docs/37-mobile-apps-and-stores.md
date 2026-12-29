# 37 · Mobile apps and the app stores

> **Not legal advice.** Store rules, fees and age laws changed several times in 2026 and more dates fall in early 2027. Reopen the linked page before acting on a number.

For small teams shipping an Expo, React Native or wrapped web app on the same backend as their website. The snippets are illustrative and not covered by this repo's tests.

## What goes wrong

- **Keys ship inside the app.** A 2026 study tested 444 iOS apps that use language models. 282 exposed credentials that could be exploited just by watching their traffic ([Gao et al.](https://arxiv.org/abs/2606.12212)).
- **The app is a website in a frame.** Apple wants an app to go beyond "a repackaged website" ([guideline 4.2](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality)).
- **The launch date ignores the store.** A new personal Google Play account must run a 14-day test before it can even apply for production.
- **An API change breaks people who never updated.** A store release doesn't replace the old client.
- **A home address appears on the store listing** once the app makes money.

## The decisions

### 1. PWA, wrapper or native?

| Choice | Pick it when | Cost |
|---|---|---|
| **PWA** | Users arrive by link and you don't need store search or deep device access | No review or store fee. On iOS, web push works only for a web app [added to the Home Screen](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| **Wrapper** (Capacitor or similar) | The web app is good and you will add real native value: offline use, camera, share sheet, useful push | Highest 4.2 risk, plus WebView security work |
| **Expo / React Native** | Mobile is a main way people use the product | A second client to test and support for years |

Start with the PWA. Move when users keep asking for the store, Home Screen installs are too rare for push to work, or a core feature needs a native API.

Apple also rejects apps made from a commercial template or app generator unless the content's owner submits them ([4.2.6](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality)). An agency should ship from the client's account.

### 2. Accounts, identity and what becomes public

| | Apple | Google Play |
|---|---|---|
| Fee | [99 USD a year](https://developer.apple.com/programs/enroll/) | [25 USD once](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) |
| Individual | Your legal name is the seller name | Legal name, country and developer email are shown; [full address if you monetize](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en) |
| Organization | Legal entity (no trade names), D-U-N-S number, working website on your own domain | D-U-N-S number; legal name, address, email and phone are [shown](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en) |

A D-U-N-S number is free. Google says it can take up to 30 days and must match your payments profile exactly. Apply early.

**Google's testing rule.** Personal accounts created after 13 November 2023 need a closed test with at least **12 testers opted in for 14 continuous days**. The production review after that usually takes up to seven days ([Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)). Guides that say 20 are out of date. Invite more than 12: anyone who leaves and returns restarts their count.

**EU trader status.** Articles 30 and 31 of the Digital Services Act make stores verify and show traders' contact details. Apple displays an address, phone number and email on the product page in the 27 EU states. An individual may use a P.O. Box; an organization shows its D-U-N-S address ([Apple](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/)). Apps with no declared status are [removed from the EU store](https://developer.apple.com/news/upcoming-requirements/). A hobby app may not make you a trader; a paid SaaS client very likely does.

### 3. The review rules small apps fail

| Rule | What to build |
|---|---|
| **Account deletion** ([Apple 5.1.1(v)](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/), [Google](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)) | A deletion option that is easy to find in the app. Deactivation is not enough. Most apps may not demand an email or call. Google also wants a web link. If you use Sign in with Apple, revoke its tokens. Warn that a store subscription keeps billing until cancelled |
| **Login** ([4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)) | If you offer Google, Facebook or similar for the main account, add an equal option that collects only name and email, lets people hide their email, and doesn't track for ads without consent |
| **Privacy policy** ([5.1.1(i)](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage), [Google](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en)) | Link it in the store form **and** in the app. Google requires it even if you collect nothing |
| **Completeness** ([2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness)) | No placeholders, a live backend, a demo account with data, and purchases the reviewer can find |
| **User content** ([1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content), [Google](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en)) | Filter, report, block and published contact details. Apple's text now names AI content creation apps |
| **Third-party AI** ([5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing)) | Say what personal data goes to which AI provider, and get explicit permission **before** the first request. A line in the policy is not permission |

"Sign in with Apple is mandatory" is outdated. The guideline describes features, not a brand, and exempts apps that use only their own login. Sign in with Apple is still the simplest answer.

Give the reviewer a seeded tenant with no real data, and a way through 2FA that works for that account only. See also [data export and deletion](feature-threats/data-export-and-deletion.md) and [AI features](09-ai-features.md).

### 4. Privacy forms must match the traffic

- **Apple privacy labels** cover your code and your SDKs ([Apple](https://developer.apple.com/app-store/user-privacy-and-data-use/)).
- **Privacy manifests:** [listed SDKs](https://developer.apple.com/support/third-party-SDK-requirements/) must include one. Some ordinary APIs, such as user defaults and file timestamps, need a declared reason. App Store Connect has refused uploads without it [since 1 May 2024](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api).
- **App Tracking Transparency** is needed when you link your data with other companies' data for ads or ad measurement, or share it with data brokers. No tracking means no prompt.
- **Google Data safety** is required for every published app, including closed tests and apps that collect nothing. [SDK and WebView transfers count](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).

Run the release build through a proxy once and compare the hosts you see with both forms. EU consent rules still apply on top ([chapter 10](10-privacy-and-gdpr.md)).

### 5. Age ratings and age signals

**Ratings.** Apple added declarations for shared location and for dating or relationship features, including romantic AI companions. Every app must answer by **12 January 2027**. Dating and relationships means at least 18+ ([Apple](https://developer.apple.com/news/?id=yxkh08us)).

**Age-signal laws** reach ordinary apps, not only children's apps. Status at the end of December 2026:

| Place | Status | What it asks of developers |
|---|---|---|
| **Texas**, SB 2420 | In force. Applied to new Apple Accounts [since 4 June 2026](https://developer.apple.com/news/?id=sg176nne) after an injunction was stayed. The Supreme Court [refused to lift the stay](https://www.supremecourt.gov/docket/docketfiles/html/public/25a1390.html) on 6 July; the case continues | [Rate the app and each purchase, use the store's age and consent data, and give notice of significant changes](https://capitol.texas.gov/tlodocs/89R/billtext/html/SB02420F.htm). No small-developer exemption appears in the text |
| **California**, AB 1043 | Operative [1 January 2027](https://california.public.law/codes/civil_code_section_1798.505) | [Request an age signal](https://california.public.law/codes/civil_code_section_1798.501) when the app is downloaded and launched. For apps installed earlier and updated since 1 January 2026, [before 1 July 2027](https://california.public.law/codes/civil_code_section_1798.502). Up to [$2,500 per affected child, $7,500 if intentional](https://california.public.law/codes/civil_code_section_1798.503) |
| **Utah, Louisiana** | Delayed to [6 May and 1 July 2027](https://www.wiley.law/alert-Key-Developments-With-State-App-Store-Accountability-Acts-as-Texas-Act-Takes-Effect). Utah's is enforced by private lawsuits | Similar to Texas |
| **Alabama, Brazil** | Alabama's rules are pending, so [Apple paused](https://developer.apple.com/support/age-assurance). Google returns age data in Brazil [from January 2027](https://developer.android.com/distribute/age-appropriate-experiences/regional-protections) | Watch |

California amended its law in 2026 with AB 1856. The section text linked above predates that amendment, so read the [current bill](https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260AB1856) for definitions and exemptions.

In practice, write one function: call Apple's [Declared Age Range API](https://developer.apple.com/support/age-assurance) or Google's [Play Age Signals](https://developer.android.com/google/play/age-signals/overview) (still beta) and turn the answer into settings such as chat off or ads off.

**In California a signal gives you "actual knowledge" of the age range.** If it says under 13, child-privacy law such as [COPPA](legal/us.md#children-coppa) may follow, so decide what happens to that account before you ship the call. Google bans using the data for ads, profiling or analytics, and Texas tells developers to delete it after verification. Keep the resulting setting, not the raw answer.

### 6. Payments: when the store takes a cut

**Digital features** normally need in-app purchase. **Physical goods and real-world services** must use [another payment method](https://developer.apple.com/app-store/review/guidelines/#other-purchase-methods). A customer who subscribed on your website may use the plan in the app, but Apple's multiplatform rule (3.1.3(b)) expects the same item to be sold in the app too.

| Where | Small developer | Standard |
|---|---|---|
| **Apple, most countries** | [15%](https://developer.apple.com/app-store/small-business-program/) up to 1 million USD in yearly proceeds. **You must enroll** | 30%; subscriptions drop to [15% after a year](https://developer.apple.com/app-store/subscriptions/) |
| **Apple, EU, from 1 Oct 2026** | [15% in-app purchase; 10% for your own processor or a web link](https://www.apple.com/newsroom/2026/08/apple-announces-changes-for-apps-in-the-european-union/) | 26% / 20% / 15% |
| **Google, new structure** | [10% on the first 1 million USD a year, plus 5% if you use Play Billing](https://support.google.com/googleplay/android-developer/answer/112622?hl=en) | Subscriptions 10%; other sales 20% (new installs) or 25% (existing); plus 5% |
| **Google, elsewhere** | 15% on the first 1 million USD | 30%; subscriptions 15% |

Google scheduled the new structure for the EEA, UK and US by June 2026, Australia by September, Korea and Japan by December, and everywhere by [30 September 2027](https://android-developers.googleblog.com/2026/03/a-new-era-for-choice-and-openness.html). In the EU, Apple makes you keep your chosen payment options for 12 months and requires a parental gate for under-18s who pay outside its system.

**US links, Apple.** Apps on the US storefront may link to a web checkout [without an entitlement](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase). The Ninth Circuit held in December 2025 that Apple may charge nothing on those purchases until the district court approves a fee ([opinion](https://www.courthousenews.com/wp-content/uploads/2025/12/epic-games-vs-apple-ninth-circuit-opinion.pdf)). We found no approved fee. The Supreme Court hears Apple's appeal on [11 January 2027](https://www.supremecourt.gov/docket/docketfiles/html/public/25-1311.html). So treat 0% as temporary: put the link behind a [remote flag](32-reliability-and-spending-limits.md#feature-flags-and-kill-switches) and don't build your margin on it.

**US links, Google.** Play Billing is not compulsory for US users while the Epic injunction applies, but the alternatives are enrolled programs. Fees on them started [1 October 2026](https://support.google.com/googleplay/android-developer/answer/15582165?hl=en). A web link costs [10% on the first 1 million USD](https://support.google.com/googleplay/android-developer/answer/16470497?hl=en) for purchases within 24 hours of the tap.

#### Let the server decide who has paid

Keep one entitlements table for web and store purchases ([chapter 33](33-billing-and-subscriptions.md#3-one-state-machine-one-entitlements-table)).

- **Apple:** use the App Store Server API and version 2 notifications. Version 1 is [deprecated](https://developer.apple.com/documentation/appstoreservernotifications). Failed deliveries are retried [five times](https://developer.apple.com/documentation/appstoreservernotifications/responding-to-app-store-server-notifications), and you can fetch missed ones.
- **Google:** send the purchase token to your backend, check it with the Play Developer API, make the token unique in your table, and don't grant access while it is `PENDING`. A purchase not acknowledged within three days is [refunded](https://developer.android.com/google/play/billing/security).
- Tie the purchase to your user with a random UUID: [`appAccountToken`](https://developer.apple.com/documentation/appstoreserverapi/appaccounttoken) on Apple, [`obfuscatedAccountId`](https://developer.android.com/google/play/billing/integrate) on Google. Otherwise one receipt can unlock many accounts.

```ts
import { Environment, SignedDataVerifier } from "@apple/app-store-server-library";
import { appleNotification } from "./store-notification";

const verifier = new SignedDataVerifier(
  appleRootCerts,          // Buffer[] from apple.com/certificateauthority
  true,                    // online revocation checks
  Environment.PRODUCTION,  // use a separate endpoint and verifier for SANDBOX
  "com.example.app",
  1234567890,              // numeric App Store ID, required in production
);

// In your route:
return appleNotification(req, {
  verifier,
  // One transaction: insert notificationUUID (unique) and queue the sync job.
  // The job asks the App Store Server API for the current state and stores that.
  saveOnceAndQueue: (uuid, originalTransactionId) => saveToDb(uuid, originalTransactionId),
});
```

[`store-notification.ts`](../examples/worker/src/store-notification.ts) is the handler, with [tests](../examples/worker/test/operations.test.ts). Anyone can post to this address, so it stops reading at 256 KB (our limit, not Apple's) and answers `413` **before** it parses anything. Then it checks the types and the signature, and only then stores. The tests use a stand-in for the verifier, not real Apple payloads.

The verifier is [Apple's own library](https://github.com/apple/app-store-server-library-node). It is written for Node, so test it on Workers before you rely on it there. See also [webhooks](08-webhooks.md).

### 7. Build deadlines

| Date | Requirement |
|---|---|
| In force | Apple: [Xcode 26 and the iOS 26 SDK, targeting iOS 13 or later](https://developer.apple.com/news/upcoming-requirements/) |
| In force | Google: new apps and updates [target API 36](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) since 31 August 2026 (extensions ended 1 November). Existing apps need API 35 to stay visible to new users on newer Android |
| 27 January 2027 | Google: stricter [location permission rules](https://support.google.com/googleplay/android-developer/answer/18100766?hl=en) and a declaration for precise location |
| February 2027 | Google: [memory and code-optimization thresholds](https://android-developers.googleblog.com/2026/08/app-quality-memory-optimization-secure-onboarding.html) |
| April 2027 | Google: apps with sign-in must [restore it on a new Android device](https://android-developers.googleblog.com/2026/08/app-quality-memory-optimization-secure-onboarding.html) (games exempt for now) |
| April 2027 | Apple: [iOS 27 SDK](https://developer.apple.com/news/?id=k1mtkt1k), and [iPhone Duo screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) for apps built with the iOS 27.1 SDK or later |
| About August 2027 | Google: probably API 37. This is our reading of its [one-year rule](https://support.google.com/googleplay/android-developer/answer/16561298?hl=en); its table has no 2027 date yet |

Upgrade Expo at least twice a year, or an urgent fix may have to wait for a toolchain upgrade.

### 8. Mobile security

**The bundle is public.** Every `EXPO_PUBLIC_` value is [readable in the compiled app](https://docs.expo.dev/guides/environment-variables/). A Supabase publishable key is fine there **only** with row level security ([chapter 15](15-supabase.md)). Every other key stays on the server.

**Tokens.** React Native's Async Storage is [unencrypted](https://reactnative.dev/docs/security). Use Keychain and Keystore through [`expo-secure-store`](https://docs.expo.dev/versions/latest/sdk/securestore/). Two traps:

- Supabase's quickstart stores the session in AsyncStorage. Its [SecureStore variant](https://supabase.com/docs/guides/auth/quickstarts/with-expo-react-native-social-sign-in) encrypts the session and keeps the key in SecureStore, because large values can be rejected.
- On iOS, saved items can survive an uninstall. Clear them on first launch and revoke the session on the server at logout.

**Links.** Any app can register `myapp://`, so never put a token in a custom-scheme link. Use [universal links](https://developer.apple.com/documentation/xcode/allowing-apps-and-websites-to-link-to-your-content) and [Android App Links](https://developer.android.com/training/app-links/about), which are tied to your domain by a file you host. Do OAuth in the [system browser, not a WebView](https://www.rfc-editor.org/rfc/rfc8252), with PKCE. Treat link parameters as untrusted input.

**Certificate pinning.** Skip it by default. It limits interception by a rogue certificate authority, but a server change can lock out every installed app, and Android [does not recommend it](https://developer.android.com/privacy-and-security/security-ssl). If a bank or health client demands it, include backup pins and rehearse the rotation.

**App Attest and Play Integrity** give your server evidence that a request comes from your real app. Add them when scripted signups, SMS or AI calls cost you money despite [rate limits](07-forms-and-abuse.md). Verify on the server, log before you enforce, and keep a fallback: [not every Apple device supports App Attest](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity), and Play Integrity allows [10,000 requests a day](https://developer.android.com/google/play/integrity/overview) by default. Neither replaces authorization: a real app can still ask for someone else's record.

**WebViews.** Load only your own HTTPS origins and open everything else in the browser. Any script in the page can call a native bridge, and Android's [can't verify which frame is calling](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges).

**Push.** Apple says not to send [sensitive or confidential data](https://developer.apple.com/app-store/review/guidelines/#apple-sites-and-services) and requires opt-in for marketing. Firebase encrypts in transit but [not end to end](https://firebase.google.com/docs/cloud-messaging/encryption). Send "You have a new message" and an ID; fetch the content after login. Delete the push token at logout, or the next user of the phone gets the last user's alerts.

Use [OWASP MASVS](https://mas.owasp.org/MASVS/) as the review list.

### 9. Releases: old versions live on

- **Phase it.** Apple releases to automatic updaters over 7 days (1, 2, 5, 10, 20, 50, 100%) and lets you [pause for up to 30 days](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/). Google's [staged percentage](https://support.google.com/googleplay/android-developer/answer/6346149?hl=en) moves only when you raise it, and not on a first release. Stopping a rollout doesn't fix phones that already updated.
- **Watch crashes** per version from day one, [without personal data](32-reliability-and-spending-limits.md#errors-and-traces-without-personal-data). Stop when the new version crashes more than the old one.
- **Keep the API compatible.** Only add fields, and never change what a field means. Send the app version on every request, and remove an old route when its measured traffic is near zero. The contract step of a migration ([chapter 12](12-shipping-safely.md)) waits months here.
- **Build the forced upgrade into version 1.**

```ts
// Server: a compatibility gate, not a security control. The header can be faked.
const MIN_BUILD = { ios: 120, android: 118 } as const;

export function upgradeRequired(req: Request): Response | null {
  const platform = req.headers.get("x-app-platform");
  if (platform !== "ios" && platform !== "android") return null; // web client
  const build = Number(req.headers.get("x-app-build"));
  if (Number.isInteger(build) && build >= MIN_BUILD[platform]) return null;
  return Response.json({ error: "upgrade_required" }, { status: 426 });
}
```

On 426 the app shows one screen with a store link. Keep login, data export and account deletion reachable. Raise the minimum only when the new build is at 100% in both stores.

**Over-the-air updates.** EAS Update replaces JavaScript, styles and images, [not native code](https://docs.expo.dev/eas-update/introduction/).

- **Apple's** licence allows downloaded interpreted code if it doesn't change the app's primary purpose, bypass system security or create a store ([agreement](https://developer.apple.com/support/downloads/terms/apple-developer-program/Apple-Developer-Program-License-Agreement-English.pdf)). Guideline 2.5.2 is stricter in tone: no code that adds or changes features.
- **Google** bans self-updating native code but exempts [interpreted code](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en), which must still follow every policy.

So use it for bug fixes, copy and small changes. Send new features, new data collection and anything about payments through review. Set a [runtime version](https://docs.expo.dev/eas-update/runtime-versions/) policy so an update never lands on incompatible native code, [roll out by percentage](https://docs.expo.dev/eas-update/rollouts/), and practise a [rollback](https://docs.expo.dev/eas-update/rollbacks/). Whoever can publish an update can change the app on every phone, so guard that Expo account and CI token like production ([chapter 28](28-team-secrets-and-access.md)).

## Common mistakes

- Copying privacy forms from another app while an SDK sends more.
- Assuming the Apple 15% rate is automatic.
- Removing an API field because the website no longer uses it.

## Checklist

**Four to six weeks before**
- [ ] Account type, D-U-N-S and public contact details settled; EU trader status verified
- [ ] Google closed test running with more than 12 testers (new personal accounts)
- [ ] Apple Small Business Program approved; payment route chosen per region

**In the build**
- [ ] Account deletion in the app and by web link
- [ ] Consent before personal data reaches a third-party AI
- [ ] Report, block and filter if users or AI create content
- [ ] Age signals requested where required, with a tested under-13 path
- [ ] Release bundle searched for secrets; tokens in Keychain/Keystore
- [ ] Logout revokes the session and the push token
- [ ] Purchases verified on the server; renewal, refund and expiry tested
- [ ] Store notification endpoint limits the body size before parsing
- [ ] Forced-upgrade screen tested; crash reports arrive without personal data

**At submission**
- [ ] SDK and target API meet the current deadline
- [ ] Privacy labels, manifests and Data safety match observed traffic
- [ ] Age-rating answers include the January 2027 questions
- [ ] Privacy policy linked in store and app
- [ ] Demo account works from a clean phone; review notes explain new features, AI and purchases
- [ ] Release build tested on a real iPhone and a cheap Android phone
- [ ] Phased rollout on, with a written stop rule

## Sources

Checked 2026-12-29. Links rechecked 2026-12-30. Other sources are linked where they are used. Start with:

[App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (last updated 16 October 2026) · [Apple upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) · [Apple age assurance Q&A](https://developer.apple.com/support/age-assurance) · [Apple EU terms](https://developer.apple.com/support/dma-and-apps-in-the-eu/) · [Google Play service fees](https://support.google.com/googleplay/android-developer/answer/112622?hl=en) · [Google Play US policy updates](https://support.google.com/googleplay/android-developer/answer/15582165?hl=en) · [OWASP MASVS](https://mas.owasp.org/MASVS/)

---

[← Accessibility and search](36-accessibility-and-search.md) · [Contents](../README.md#contents)
