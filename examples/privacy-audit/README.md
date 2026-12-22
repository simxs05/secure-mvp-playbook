# Privacy audit

Your privacy policy must describe what your site **actually** does. This script loads your pages in a real browser (one page, a list, or a same-origin crawl, signed in if you want) and lists:

- every cookie (first or third party, expiry, flags)
- every `localStorage` / `sessionStorage` key
- every third-party host the page contacted (fonts, analytics, embeds, chat widgets). Each one receives the visitor's IP address.

```bash
npm install
npx playwright install chromium        # or: AUDIT_CHANNEL=chrome to use your installed Chrome
node audit.mjs https://your-site.com   # add --json for machine-readable output
node audit.mjs https://your-site.com https://your-site.com/pricing   # several pages in one browser session
node audit.mjs https://your-site.com --crawl 30                     # follow same-origin links, up to 30 pages (default 20)
node audit.mjs https://your-site.com --inventory ../../security/data-inventory.json   # exit 1 on any host not in the inventory, on any page
npm test                               # 12 fixture tests: one page, the inventory check, a 3-page crawl, and signed-in audits
```

Use the output to write the cookie table and the "who receives your data" section ([chapter 17](../../docs/17-privacy-policy-and-terms.md)), and re-run it before each release: if the list changes, the policy changes too.

`--inventory <file>` reads `thirdPartyHosts` from a data inventory ([`security/data-inventory.json`](../../security/data-inventory.json) is the one for this repo) and fails if the page contacted a host that is not listed with `"contactedFrom": ["browser", ...]`. Entries are exact hosts or `*.example.com` (any subdomain, not the domain itself). Hosts the server calls (an email API, for example) belong in the inventory too, but the browser audit cannot see them. See [chapter 24](../../docs/24-security-gates.md).

## More than one page, and pages behind sign-in

A tracker added to the pricing page or the dashboard never shows up if you only audit the home page. Pass several URLs, or `--crawl [N]` to follow same-origin links breadth first (off-site links, `mailto:`, fragments and `/logout` or `/sign-out` links are skipped). Everything runs in one browser session, so cookies set on one page are seen on the next. The report says which page contacted each third-party host, and `--inventory` checks the hosts from every page.

For pages behind sign-in, use one of:

- `--storage-state state.json`: a Playwright [storageState](https://playwright.dev/docs/auth) file with the session cookie, for example saved by `npx playwright codegen --save-storage=state.json https://your-site.com/login`. It holds a live session: keep it out of git and use a test account.
- `--login login.mjs`: a script whose default export is `async (page, context) => {...}`. It runs first, in the same session, and can fill in the login form from environment variables. Requests made during login are audited too.

```bash
node audit.mjs https://your-site.com/app --crawl 20 --login ./login.mjs --inventory ../../security/data-inventory.json
```

Run signed-in crawls against staging with a test account: a crawler clicks nothing, but it does follow every link, including ones that change state through `GET` if your app has any.
