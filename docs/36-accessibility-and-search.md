# 36 · Accessibility, search and being found

A product has to be usable by the person who arrives and findable by the person who hasn't yet. The two share most of their fixes: real HTML, clear titles, real text. This chapter also covers the opposite: keeping test pages, previews and private screens out of sight.

For the legal side, see [EU accessibility law](legal/eu.md#accessibility) and [the ADA in the US](legal/us.md#accessibility-ada).

## What goes wrong

- **The same six mistakes, everywhere.** WebAIM scanned the home pages of the top million sites in February 2026. It found an average of 56.1 errors per page, and 95.9% of pages had detectable WCAG failures. Six categories made up 96% of all errors ([WebAIM Million 2026](https://webaim.org/projects/million/)):

  | Problem | Home pages affected |
  |---|---|
  | Low contrast text | 83.9% |
  | Images without alt text | 53.1% |
  | Form fields without labels | 51% |
  | Empty links | 46.3% |
  | Empty buttons | 30.6% |
  | No page language set | 13.5% |

- **A widget sold as the fix.** The FTC ordered accessiBe to pay $1 million over claims that its plug-in could make any website WCAG-compliant ([FTC, April 2025](https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million)). Businesses that bought it between March 2019 and February 2023 and received a claim notice can apply for a refund until 17 March 2027 ([FTC, December 2026](https://www.ftc.gov/news-events/news/press-releases/2026/12/ftc-announces-claims-process-companies-harmed-accessibes-deceptive-promises-about-its-automated-web)).
- **A debug file ships with the release.** On 31 March 2026 a source map published in an npm package exposed the full source of Anthropic's Claude Code CLI. The company called it a packaging issue caused by human error ([InfoQ](https://infoq.com/news/2026/04/claude-code-source-leak)).
- **The wrong site gets indexed.** The launch site still carries `noindex` from development, and staging was "hidden" with robots.txt, which does not hide pages.

## The decisions: accessibility

**Target:** WCAG 2.2 level AA, on whole pages and whole flows. If one step of checkout fails, no page in that flow conforms ([W3C, conformance](https://www.w3.org/WAI/WCAG22/Understanding/conformance)). Start with sign-up, login, payment and the main task.

### Start with HTML, not ARIA

- Actions are `<button>`, navigation is `<a href>`. A `<div onclick>` has no role, focus or keyboard support.
- One `<h1>`, headings in order, and `<header>`, `<nav>`, `<main>`, `<footer>`. Add a "Skip to content" link first.
- An icon-only button needs a name: `<button aria-label="Delete invoice 42">`.
- Set the language: `<html lang="en">`. Mark passages in another language with their own `lang`.
- Use ARIA only where HTML has no element for the job. In the WebAIM scan, pages with ARIA averaged 59.1 errors against 42 without (partly because they are more complex).

### Numbers to design with

Criteria and exceptions are in [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

| What | Minimum (AA) | In practice |
|---|---|---|
| Text contrast (1.4.3) | 4.5:1; 3:1 for large text (18pt, or 14pt bold) | On white, `#767676` passes (4.54:1) and `#777777` fails (4.48:1) |
| Controls and meaningful graphics (1.4.11) | 3:1 against adjacent colours | Input borders, icons, chart lines |
| Target size (2.5.8) | 24 by 24 CSS px, or enough spacing | Aim for 44 px on touch screens |
| Zoom (1.4.4) and reflow (1.4.10) | Works at 200% text, and at 320 px width without sideways scrolling | Data tables and maps may scroll in their own box |
| Dragging (2.5.7) | A way to do it without dragging | "Move up" and "Move down" buttons on a sortable list |

Never carry meaning by colour alone.

### Keyboard and focus

- Everything works with Tab, Shift+Tab, Enter, Space, Escape and arrow keys, in visual order. No positive `tabindex`.
- A focused element must not be fully hidden behind a sticky header or cookie banner (2.4.11). `scroll-padding` is a [W3C-listed technique](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html).

```css
:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }
html { scroll-padding-top: 5rem; scroll-padding-bottom: 6rem; } /* sticky header, cookie bar */

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

CSS does not stop JavaScript animation or autoplaying video. Check `matchMedia('(prefers-reduced-motion: reduce)')` there.

### Forms and errors

A placeholder is not a label. Put the error and the fix in text next to the field. After a failed submit, focus the first invalid field and keep what was typed.

```html
<label for="email">Work email</label>
<input id="email" name="email" type="email" autocomplete="email" required
       aria-invalid="true" aria-describedby="email-error">
<p id="email-error">Enter an address like name@example.com.</p>
```

- Don't ask for the same information twice in one process (3.3.7).
- Payments, legal commitments and data deletion must be reversible, checked or confirmed (3.3.4).

### Login people can complete

Accessible authentication (3.3.8) bans steps that depend on memory or transcription unless there is help or another way. From the [W3C explanation](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html):

- Let password managers fill the fields, and never block paste. Use `autocomplete="username"`, `current-password` and `new-password`.
- A code that must be retyped by hand fails. Use **one** input with `autocomplete="one-time-code"` and `inputmode="numeric"`, and test pasting into it.
- Email links and device sign-in (WebAuthn) are accepted alternatives. See [chapter 04](04-sessions-and-login.md) for building email links safely.
- Puzzle CAPTCHAs need an alternative. Cloudflare says [Turnstile](https://developers.cloudflare.com/turnstile/) avoids puzzles and meets WCAG 2.2 AA.

### Images, charts and tables

Alt text rules, following the [W3C decision tree](https://www.w3.org/WAI/tutorials/images/decision-tree/):

- **Informative:** say what it means here. "Dashboard showing three overdue invoices", not "screenshot".
- **Inside a link or button:** name the destination or action.
- **Decorative, or repeats nearby text:** `alt=""`.
- **Charts:** a one-sentence takeaway in the text, plus the data in a table.
- **Data tables:** real `<table>`, a `<caption>`, and `<th scope="col">` or `scope="row">`.

### Modals and live messages

Use the native `<dialog>`. With `showModal()` the browser makes the rest of the page inert, moves focus inside and closes on Escape ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog)). Give it a name and a visible close button. Focus should return to the control that opened it ([ARIA dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)).

```html
<button type="button" id="open-delete">Delete project</button>
<dialog id="delete-dialog" aria-labelledby="delete-title">
  <h2 id="delete-title">Delete this project?</h2>
  <form method="dialog">
    <button value="cancel" autofocus>Cancel</button>
    <button value="delete">Delete</button>
  </form>
</dialog>
<div id="status" role="status" aria-live="polite"></div>
<script nonce="REPLACE_PER_REQUEST">
  const dialog = document.getElementById('delete-dialog');
  document.getElementById('open-delete').addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'delete') {
      document.getElementById('status').textContent = 'Deleting project';
    }
    dialog.returnValue = '';
  });
</script>
```

"Saved", "3 results" and similar messages must reach screen readers without moving focus (4.1.3). Put the empty `role="status"` element in the page first, then change its text ([MDN](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions)).

### Testing: what a scanner finds and what it can't

Deque, which makes axe, compared automated results with full audits covering 13,000+ pages and page states and about 295,000 issues. Automation found **57.38% of issues by volume** ([Deque](https://www.deque.com/automated-accessibility-coverage-report/)). The often-quoted 20 to 30% counts success criteria instead. Deque sells these tools, and either way a clean scan is not conformance.

**1. Automated, on every pull request.** Based on the [Playwright guide](https://playwright.dev/docs/accessibility-testing). The `wcag22aa` tag matters: axe leaves its WCAG 2.2 target-size rule [off by default](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md).

```ts
// npm i -D @playwright/test @axe-core/playwright   (set use.baseURL in playwright.config.ts)
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const path of ['/', '/pricing', '/signup', '/login']) {
  test(`no detectable WCAG A/AA violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations).toEqual([]);
  });
}
```

Add signed-in pages, and scan states too: open menu, failed form, open modal.

**2. Keyboard pass, every release.** Without a mouse, sign up, log in, do the main task, and open and close every menu and modal. You should always see where you are and never get stuck.

**3. Screen reader pass, before launch and after big UI changes.** NVDA is free on Windows; VoiceOver is built into macOS and iOS. In WebAIM's last survey, JAWS (40.5%) and NVDA (37.7%) were the main desktop screen readers and VoiceOver was 9.7% ([survey of December 2023 to January 2024](https://webaim.org/projects/screenreadersurvey10/)), so a Mac-only test misses most users. Listen for: page title, heading list, field names, errors, status messages.

**4. Zoom to 200%, then to a 320 px wide window.** Once you have paying users, pay a few people with disabilities to try the main task.

### Overlays, and what to publish instead

An overlay script runs on top of your page. It can't reliably know what an image means or repair a broken checkout. The FTC order bars accessiBe from claiming its product makes any site WCAG-compliant without evidence. Hold your own marketing to that: no "fully compliant" without an audit.

Publish an accessibility statement. W3C's minimum is a commitment, the standard you applied and a contact for problems. It also recommends listing known limitations and what you tested with ([W3C](https://www.w3.org/WAI/planning/statements/)). For example: "We aim for WCAG 2.2 AA. Last tested [date] with [browsers and screen readers]. Known issue: [issue], fix planned by [date]. Report a problem: [email]."

## The decisions: search

### The technical SEO that matters

| Item | Do this |
|---|---|
| Status codes | Missing pages return a real `404` or `410`, not a `200` with "not found" text ([Google](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes)). In Next.js, `notFound()` after streaming has started keeps status 200 and adds `noindex` instead ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/not-found)) |
| Redirects | `301` or `308` for permanent moves, straight to the closest equivalent page. Keep them at least a year. Sending everything to the home page may be treated as a soft 404 ([Google](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes)) |
| Canonical | One absolute, self-referencing `rel="canonical"` per page. Redirect http, `www` and old domains to one host. Don't use robots.txt or `noindex` to pick a canonical ([Google](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)) |
| Sitemap | Only canonical, public URLs that return 200. Limit: 50,000 URLs or 50 MB per file. Google ignores `priority` and `changefreq`, and uses `lastmod` only if it is accurate ([Google](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)) |
| Titles | Unique, descriptive, matching the visible `<h1>`. Google sets no length limit; long ones get cut off ([Google](https://developers.google.com/search/docs/appearance/title-link)) |
| Rendering | Public pages arrive as HTML from the server or the build. Google runs JavaScript, but not all bots can ([Google](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)). Links are `<a href>` |
| Structured data | JSON-LD that matches what the page shows, never invented reviews. Valid markup guarantees nothing ([Google](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)). The software-app rich result needs a price **and** a real rating or review ([Google](https://developers.google.com/search/docs/appearance/structured-data/software-app)) |

In Next.js most of this lives in one place:

```tsx
// app/layout.tsx
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  metadataBase: new URL('https://example.com'),
  title: { default: 'Acme: invoices for freelancers', template: '%s | Acme' },
  description: 'Send an invoice in a minute and see who has paid.',
  openGraph: {
    type: 'website',
    siteName: 'Acme',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Acme invoice screen' }],
  },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
```

```tsx
// app/pricing/page.tsx
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pricing',
  alternates: { canonical: '/pricing' },
};

export default function Pricing() {
  return <main><h1>Pricing</h1></main>;
}
```

Set the canonical **per page**. A canonical of `/` in the root layout is inherited, and tells Google every page is a copy of the home page.

**Social cards.** Open Graph requires `og:title`, `og:type`, `og:image` and `og:url`, and an image should have `og:image:alt` ([ogp.me](https://ogp.me/)). The image must load without login. Next.js fills in the title, but not `og:url`: add `openGraph.url` on pages people share, and repeat the image there, because a page's `openGraph` replaces the layout's. Check by sending yourself the link in a chat app.

### Keeping pages out of the index

| Goal | Right tool | Why |
|---|---|---|
| Private data: app, admin, customer files | **Authentication on the server** | The only real access control. Google treats `401` and `403` as pages that don't exist |
| Public but not for search: thank-you pages, internal search results | `noindex` (meta tag, or `X-Robots-Tag` header for PDFs and other files) | The crawler must be able to fetch the page to see it, so **don't also block it in robots.txt** ([Google](https://developers.google.com/search/docs/crawling-indexing/block-indexing)) |
| Save crawling on endless filter URLs | robots.txt `Disallow` | Controls crawling, not indexing. A blocked URL can still be listed if others link to it ([Google](https://developers.google.com/search/docs/crawling-indexing/robots/intro)) |
| Already indexed by mistake | Delete or protect it first, then use the Removals tool | The tool's effect expires after about six months ([Google](https://developers.google.com/search/docs/crawling-indexing/remove-information)) |

Don't list secret paths in robots.txt: the file is public.

**Previews and staging:**

- **Vercel** adds `X-Robots-Tag: noindex` to preview deployments, but **not** when a preview is served from a custom domain assigned to a branch, such as `staging.example.com` ([Vercel](https://vercel.com/docs/deployments/environments)). Protect that domain or add the header.
- **Cloudflare Pages** previews are public by default, with `noindex` ([Cloudflare](https://developers.cloudflare.com/pages/configuration/preview-deployments/)).
- **Workers** version URLs are public once enabled, and the docs mention no `noindex`. Set `preview_urls = false` or put them behind Access ([Cloudflare](https://developers.cloudflare.com/workers/configuration/previews/)).

`noindex` is not protection. Use the access controls in [chapter 16](16-vercel.md) and [chapter 21](21-advanced-platforms.md).

### AI-written content

Google does not ban AI content. Its guidance accepts AI as a help with research and structure, and asks you to check accuracy, including titles and alt text ([Google](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)). What breaks the rules is **scaled content abuse**: many pages made mainly to manipulate rankings, without adding value for users ([spam policies](https://developers.google.com/search/docs/essentials/spam-policies)). Two hundred "best X for Y" pages from one prompt fit that description.

### AI search and AI training are separate switches

| Control | What it decides |
|---|---|
| `GPTBot` | Use of your content for training OpenAI models ([OpenAI](https://developers.openai.com/api/docs/bots)) |
| `OAI-SearchBot` | Appearing in ChatGPT search answers |
| `ChatGPT-User` | Fetches a user asked for; OpenAI says robots.txt may not apply |
| `ClaudeBot` | Collection that may be used for training Claude ([Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler)) |
| `Claude-SearchBot`, `Claude-User` | Search indexing, and fetches a user asked for; Anthropic says robots.txt can block both |
| `PerplexityBot` | Appearing in Perplexity results. `Perplexity-User` generally ignores robots.txt ([Perplexity](https://docs.perplexity.ai/guides/bots)) |
| `Google-Extended` | Training of future Google models, and grounding **outside** Search. No effect on Search inclusion or ranking. It has no user agent of its own, so it never shows in logs ([Google](https://developers.google.com/crawling/docs/google-extended)) |
| Search Console → Settings → Search generative AI | Appearing in AI Overviews, AI Mode and Discover's AI features. Default is Include, available to all sites since 31 August 2026, and not a ranking signal elsewhere in Search ([Google](https://support.google.com/webmasters/answer/16908024?hl=en)) |

So the common advice "block Google-Extended to leave AI Overviews" is wrong. Use the Search Console control.

**A sensible default for a SaaS:** allow the search bots and decide on training separately. To allow search and refuse training:

```txt
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
Disallow: /

User-agent: *
Disallow: /*?sort=

Sitemap: https://example.com/sitemap.xml
```

Google's crawlers follow only the most specific matching group and ignore `*` when they have their own ([Google](https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt)). If you add a group for one bot, repeat your general rules in it. Rules apply per host, so `app.example.com` needs its own file. robots.txt is a request; to enforce it, block at the edge. On Cloudflare, check the zone's **AI Crawler and Agent access policies**. New domains allow search, agents and training by default ([Cloudflare](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/)).

**llms.txt, honestly.** It is a [community proposal](https://llmstxt.org/) from 2024 for a Markdown overview of a site. Google says Search doesn't use it, and that AI features need no special file or markup, only an indexed page that can show a snippet ([Google](https://developers.google.com/search/docs/appearance/ai-features)). It may help coding agents read developer docs. It is not a ranking tactic; plain-text pages with prices, limits and integrations are a better use of the hour.

### Search Console set-up

1. Add a **Domain property** and verify it with the DNS record. It covers subdomains. Leave the record in place ([Google](https://support.google.com/webmasters/answer/9008080?hl=en)).
2. Add a second owner. If every verified owner loses access, everyone does.
3. Submit the sitemap.
4. Run **URL Inspection → Test live URL** on the home and pricing pages. Check the screenshot, "Indexing allowed" and the canonical. Request indexing if needed; it usually takes about a day, without guarantee ([Google](https://support.google.com/webmasters/answer/9012289?hl=en)).
5. Look at Page indexing weekly for the first month, then monthly.

### More than one language

- **One URL per language** (`/en/`, `/de/`), with a visible switcher. Don't redirect by IP or browser language: Googlebot mostly crawls from the US and sends no `Accept-Language` ([Google](https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites)).
- **hreflang:** every version lists itself and all the others with full URLs, plus `x-default`. Without return links it is ignored. The UK is `en-GB`, not `en-UK` ([Google](https://developers.google.com/search/docs/specialty/international/localized-versions)). In Next.js, use `alternates.languages`.
- Translate titles, errors, emails and alt text too. Set `lang` on each version, and `dir="rtl"` where needed. Format dates, money and plurals with the `Intl` APIs.
- Before a second language exists, just keep strings out of components and leave room for longer text.

## Pre-launch cleanup

Run these against **your own** site and database only. Set `SITE` first. Apps that answer every path with the home page return `200` for everything, so compare the content type too.

```sh
SITE=https://example.com
```

**Test accounts and seeded data.** Review the rows before deleting anything, and take a [backup](11-backups.md). Start with test admins.

```sql
-- Supabase / Postgres
select id, email, created_at, last_sign_in_at from auth.users
where email ~* '(test|demo|example\.|mailinator|\+)' order by created_at;
```

```sh
# D1 (adjust the table name)
npx wrangler d1 execute my-db --remote \
  --command "SELECT id, email FROM users WHERE email LIKE '%test%' OR email LIKE '%@example.%'"
```

Supabase runs seed files on the first `supabase start` and on every `supabase db reset` ([docs](https://supabase.com/docs/guides/local-development/seeding-your-database)). Keep real passwords out of them and never reset a linked production database. Also look for test payment keys, 100% discount codes and fixed OTP codes.

**Old pages, backups and debug routes.** Forgotten copies can expose source, credentials or bugs you already fixed ([OWASP](https://wstg.owasp.org/latest/06-Configuration_and_Deployment_Management/03-Review_Old_Backup_and_Unreferenced_Files_for_Sensitive_Information)).

```sh
# Routes in the code that sound temporary (Next.js; adjust the folders)
find app pages src -type f 2>/dev/null | grep -iE '(debug|test|demo|old|backup|playground|seed)'

# Files that should never answer
for p in .env .git/HEAD backup.zip dump.sql debug api/debug api/seed test admin old; do
  curl -s -o /dev/null -w "%{http_code} %{content_type} /$p\n" "$SITE/$p"
done
```

**Preview URLs and forgotten subdomains.** Certificates are public, so your subdomains are too. Remove dead DNS records as in [chapter 18](18-domains-dns-and-email.md).

```sh
curl -s 'https://crt.sh/?q=example.com&output=json' | jq -r '.[].name_value' | sort -u
grep -rnE '(vercel\.app|pages\.dev|workers\.dev|localhost:[0-9]+)' app src public 2>/dev/null
curl -sI https://staging.example.com | grep -iE '^(HTTP|x-robots-tag|location)'
```

Open a preview URL in a private window: you should see a login, not the app.

**Source maps.** They turn minified code back into readable source. Next.js [doesn't publish them in production unless you opt in](https://nextjs.org/docs/app/api-reference/config/next-config-js/productionBrowserSourceMaps). Vercel can also gate `.map` files, on by default for new projects only ([docs](https://vercel.com/docs/deployment-protection/protected-source-maps)). To keep readable errors, upload maps to your error tracker and delete them from the output. Hiding maps doesn't protect a secret: if a key is in the bundle, [rotate it](06-secrets-and-keys.md).

```sh
find .next/static dist out public -name '*.map' 2>/dev/null
curl -s "$SITE" | grep -oE '/_next/static/[^"\\]+\.js' | sort -u | while read -r f; do
  curl -s -o /dev/null -w "%{http_code} %{content_type} $f.map\n" "$SITE$f.map"
done
npm pack --dry-run    # only if you publish a package: read the file list
```

**Detailed error messages.** Send broken input to your own API. The reply should be a short message and a reference ID, with no stack trace, SQL, file path or library version. Details go to the log.

```sh
curl -s -X POST "$SITE/api/projects" -H 'content-type: application/json' -d '{"broken' \
  | grep -iE '(at .+:[0-9]+:[0-9]+|node_modules|syntax error at|relation ".+"|SQLITE_)' \
  && echo 'LEAK: fix the error handler'
```

**Directory listings.** Rare on Vercel and Workers, common on a VPS and in storage buckets. For Supabase, check that anonymous users can't list a bucket ([chapter 15](15-supabase.md)).

```sh
for d in uploads/ files/ assets/ images/ backup/; do
  curl -s "$SITE/$d" | grep -qiE '<title>(index of|directory listing)' && echo "LISTING: /$d"
done
```

**Placeholder text and stray `noindex`.**

```sh
grep -rniE '(lorem ipsum|TODO|FIXME|coming soon|your company|john doe|example\.com|\[company\])' app src public content 2>/dev/null
curl -sIL "$SITE" | grep -i x-robots-tag
curl -sL "$SITE" | grep -ioE '<meta[^>]+robots[^>]*>|<title>[^<]*|<link[^>]+canonical[^>]*>'
```

Read legal pages, emails and empty states by eye. Remove invented testimonials and logos.

**Broken links.** [linkinator](https://github.com/JustinBeckwith/linkinator) follows links on your site:

```sh
npx linkinator "$SITE" --recurse
```

It requests every page it finds, so make sure no `GET` link changes data. Finally, open a URL that doesn't exist: `curl -s -o /dev/null -w '%{http_code}\n' "$SITE/no-such-page"` should print `404`.

The snippets in this chapter are illustrative and are not covered by the repo's tests. Adapt paths and table names.

## Common mistakes

- Treating a green axe run or a Lighthouse score of 100 as "accessible".
- Six separate boxes for a login code that break paste.
- `noindex` and a robots.txt block on the same page, so the crawler never sees the `noindex`.
- Shipping the staging `noindex` to production.
- One canonical in the root layout for the whole site.
- Blocking every AI bot, then asking why assistants never mention the product.

## Checklist

- [ ] axe runs in CI on public and signed-in pages, with the `wcag22aa` tag
- [ ] Sign-up, login, payment and the main task pass by keyboard and by screen reader
- [ ] Contrast, labels, alt text, button names and `lang` correct; works at 200% zoom and 320 px
- [ ] Paste and password managers work on every login and code field
- [ ] Accessibility statement published with a monitored contact
- [ ] Public pages arrive as HTML with unique titles and their own canonical
- [ ] Sitemap submitted; Search Console domain property has two owners
- [ ] Private pages, previews and staging need login; no stray `noindex` in production
- [ ] AI search, AI training and Google's generative AI setting each decided on purpose
- [ ] Test accounts, seeded rows, test keys and discount codes removed
- [ ] No public source maps, debug routes, backups or directory listings
- [ ] Errors show no internals; unknown URLs return 404; no placeholder text or broken links

## Sources

The links in the text, mainly:

- **Accessibility:** [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [WebAIM Million 2026](https://webaim.org/projects/million/) · [Deque coverage report](https://www.deque.com/automated-accessibility-coverage-report/) · [FTC, accessiBe](https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million)
- **Search:** [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies) · [Google AI features](https://developers.google.com/search/docs/appearance/ai-features) · [Next.js metadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
- **Cleanup:** [OWASP, old and unreferenced files](https://wstg.owasp.org/latest/06-Configuration_and_Deployment_Management/03-Review_Old_Backup_and_Unreferenced_Files_for_Sensitive_Information) · [OWASP, improper error handling](https://wstg.owasp.org/latest/12-Error_Handling/01-Improper_Error_Handling)

Checked 2026-12-29.

---

[← From idea to paying users](35-from-idea-to-paying-users.md) · [Contents](../README.md#contents) · [Mobile apps and stores →](37-mobile-apps-and-stores.md)
