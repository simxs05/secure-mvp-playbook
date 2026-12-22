# Cookie consent (only if you need it)

Most MVPs need **no banner**: use cookieless analytics, self-host fonts, and keep only strictly necessary cookies ([chapter 10](../../docs/10-privacy-and-gdpr.md#cookies-only-what-is-strictly-necessary)). This example is for the app that really does load analytics or marketing tags. It is plain HTML and a small dependency-free module ([`consent.js`](consent.js)), with no third-party consent platform.

| Rule | How the example does it | Test |
| --- | --- | --- |
| Nothing optional before consent | Tags are written as `<script type="text/plain" data-consent="analytics" data-src="...">`. The browser neither fetches nor runs them; `activateScripts()` swaps in a real `<script>` only for accepted categories | *before any choice...*, *after Reject all...* |
| Reject as easy as accept | "Reject all" and "Accept all" sit side by side on the first layer, share one CSS class, one click each | *...equally prominent and visible without scrolling at 375px* (same computed size, weight, colours; both in the viewport) |
| Granular, nothing pre-ticked | One unchecked box per category, no "legitimate interest" switches | *granular choice...*, *before any choice...* |
| Proof of the choice | First-party `localStorage` record: categories, timestamp, policy version, source (`accept-all`, `reject-all`, `custom`, `gpc`). Log it server side too if you must prove consent later | *after Reject all...* |
| Withdraw at any time | "Cookie settings" link in the footer of every page. Withdrawing clears the category's cookies (listed in `data-cookies`) on the current host and on every parent domain (analytics tags often set `_ga` on `example.com` from `www.example.com`; add `data-cookie-domain` for a tag configured with another cookie domain) and reloads, because a script that already ran cannot be unloaded | *...withdrawing removes it and its cookie on reload* |
| Global Privacy Control | `navigator.globalPrivacyControl === true` is recorded as "Reject all", no banner is shown, and Accept cannot override it | *Global Privacy Control is treated as Reject all* |
| Ask again when the policy changes | Bump `<meta name="consent-policy-version">`; older records are ignored | *a new policy version asks again...* |

## Use it

1. Copy `consent.js`, `main.js`, `consent.css` and the banner markup from `index.html`.
2. Rewrite every non-essential tag as a `type="text/plain"` placeholder with `data-consent` and `data-src`, and list the cookies it sets in `data-cookies`.
3. Name every category, host and cookie in your policy ([chapter 17](../../docs/17-privacy-policy-and-terms.md)), and run the [privacy audit](../privacy-audit) with `--crawl` before and after accepting to confirm nothing loads early.
4. Tags that inject other tags (tag managers) can bypass this. Prefer loading each vendor directly.

## Tests

The tests reuse the Playwright install of [`examples/privacy-audit`](../privacy-audit) (same pinned version):

```bash
cd ../privacy-audit && npm ci --ignore-scripts && npx playwright install chromium
node --test ../consent/test/consent.test.mjs     # 7 tests, local stub servers, no network
```

## Why these rules

- **ePrivacy Directive Art. 5(3)**: storing or reading anything on the device needs consent, except what is strictly necessary for the service the user asked for ([consolidated text](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02002L0058-20091219)). Remembering the consent choice itself is strictly necessary.
- **EDPB Guidelines 05/2020 on consent**: withdrawing must be as easy as giving consent, and pre-ticked boxes are not valid consent ([PDF](https://www.edpb.europa.eu/system/files/documents/files/file1/edpb_guidelines_202005_consent_en.pdf); also CJEU *Planet49*, C-673/17).
- **EDPB Guidelines 03/2022 on deceptive design patterns**: written for social media interfaces, but the patterns apply to any banner, for example "Stirring" by styling the privacy-friendly option to nudge people away from it ([guidelines](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-032022-deceptive-design-patterns-social-media_en)).
- **CNIL**: "Refuser les traceurs doit être aussi aisé que de les accepter" (refusing must be as easy as accepting), on the same screen; keeping the choice, accept or refuse, for 6 months is recommended good practice; sites must be able to prove consent ([CNIL guidelines and recommendation](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/lignes-directrices-modificatives-et-recommandation)). The example does not expire the record by itself; add a check on `timestamp` if you follow the 6-month practice.
- **UK ICO**: asks for a "reject all" option that is equally prominent as accept, and no non-essential cookies before consent ([ICO cookie guidance](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/guidance-on-the-use-of-cookies-and-similar-technologies/)). The ICO is moving this guidance to "storage and access technologies"; check the current version.
- **Global Privacy Control** is a binding opt-out signal in California (CCPA regulations, 11 CCR § 7025). No EU regulator treats it as binding yet; honouring it as a refusal is simply the privacy-friendly reading.

Not legal advice.
