# Privacy audit

Your privacy policy must describe what your site **actually** does. This script loads a page in a real browser and lists it:

- every cookie (first or third party, expiry, flags)
- every `localStorage` / `sessionStorage` key
- every third-party host the page contacted (fonts, analytics, embeds, chat widgets). Each one receives the visitor's IP address.

```bash
npm install
npx playwright install chromium        # or: AUDIT_CHANNEL=chrome to use your installed Chrome
node audit.mjs https://your-site.com   # add --json for machine-readable output
npm test                               # fixture test: a page with a cookie, localStorage and a "third-party" stylesheet
```

Use the output to write the cookie table and the "who receives your data" section ([chapter 17](../../docs/17-privacy-policy-and-terms.md)), and re-run it before each release: if the list changes, the policy changes too.
