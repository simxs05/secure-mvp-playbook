# Privacy audit

Your privacy policy must describe what your site **actually** does. This script loads a page in a real browser and lists it:

- every cookie (first or third party, expiry, flags)
- every `localStorage` / `sessionStorage` key
- every third-party host the page contacted (fonts, analytics, embeds, chat widgets). Each one receives the visitor's IP address.

```bash
npm install
npx playwright install chromium        # or: AUDIT_CHANNEL=chrome to use your installed Chrome
node audit.mjs https://your-site.com   # add --json for machine-readable output
node audit.mjs https://your-site.com --inventory ../../security/data-inventory.json   # exit 1 on any host not in the inventory
npm test                               # fixture tests: a page with a cookie, localStorage and a "third-party" stylesheet, plus the inventory check
```

Use the output to write the cookie table and the "who receives your data" section ([chapter 17](../../docs/17-privacy-policy-and-terms.md)), and re-run it before each release: if the list changes, the policy changes too.

`--inventory <file>` reads `thirdPartyHosts` from a data inventory ([`security/data-inventory.json`](../../security/data-inventory.json) is the one for this repo) and fails if the page contacted a host that is not listed with `"contactedFrom": ["browser", ...]`. Entries are exact hosts or `*.example.com` (any subdomain, not the domain itself). Hosts the server calls (an email API, for example) belong in the inventory too, but the browser audit cannot see them. See [chapter 24](../../docs/24-security-gates.md).
