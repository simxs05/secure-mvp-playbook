#!/usr/bin/env node
/**
 * Privacy audit: load a page in a real browser and list what it actually does to the visitor.
 *   node audit.mjs https://your-site.com [more urls] [--crawl [N]] [--storage-state state.json] [--login login.mjs]
 *                  [--wait 4000] [--json] [--inventory ../../security/data-inventory.json]
 * Reports: cookies (first/third party, expiry, flags), localStorage/sessionStorage keys,
 * and every third-party host the page contacted (fonts, analytics, embeds...).
 * Use the output to write the "Cookies" and "Who receives data" sections of your privacy policy,
 * and re-run it before every release: if the list changes, the policy must change too.
 * With --inventory, it exits 1 if the page contacted any third-party host that the inventory does not
 * list for the browser (see security/data-inventory.json).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

/** Browser-side hosts declared in a data inventory: thirdPartyHosts entries whose contactedFrom includes "browser". */
export function allowedHostsFromInventory(inventory) {
  const hosts = Array.isArray(inventory?.thirdPartyHosts) ? inventory.thirdPartyHosts : [];
  return hosts.filter((h) => typeof h?.host === "string" && (h.contactedFrom ?? []).includes("browser")).map((h) => h.host);
}

/** "api.example.com" matches only itself; "*.example.com" matches any subdomain, not example.com itself. */
export function hostAllowed(host, pattern) {
  const h = String(host).toLowerCase().replace(/\.$/, "");
  const p = String(pattern).toLowerCase().replace(/\.$/, "");
  if (p.startsWith("*.")) return h.endsWith(p.slice(1)) && h.length > p.length - 1;
  return h === p;
}

/** Third-party hosts from an audit result that no allowed pattern covers. */
export function unlistedHosts(result, allowed) {
  return result.thirdPartyHosts.map((t) => t.host).filter((host) => !allowed.some((p) => hostAllowed(host, p)));
}

const SIGN_OUT = /\/(log-?out|sign-?out)(\/|$)/i;

/** Same-origin http(s) links on a page, without #fragments. */
export function sameOriginLinks(hrefs, origin) {
  const out = new Set();
  for (const href of hrefs) {
    let u;
    try { u = new URL(href, origin); } catch { continue; }
    if (u.origin !== origin || !/^https?:$/.test(u.protocol)) continue;
    u.hash = "";
    out.add(u.href);
  }
  return [...out];
}

/**
 * Audit one or more pages in one browser session, so cookies set on one page are seen on the next.
 *   urls      a URL or a list of URLs; the first one sets the first-party site
 *   crawl     also follow same-origin links, breadth first, up to this many pages in total (0 = off)
 *   storageState  a Playwright storageState file (cookies + localStorage), e.g. saved after signing in
 *   login     async (page, context) => {...}: runs first, in the same session, so later pages are signed in.
 *             Requests made during login are audited too (a login page can embed a captcha or a font CDN).
 */
export async function audit(urls, { waitMs = 3000, crawl = 0, storageState, login } = {}) {
  const list = (Array.isArray(urls) ? urls : [urls]).map((u) => new URL(u).href);
  if (!list.length) throw new Error("no URL to audit");
  // AUDIT_CHANNEL=chrome uses your installed Chrome instead of downloading a browser.
  const browser = await chromium.launch(process.env.AUDIT_CHANNEL ? { channel: process.env.AUDIT_CHANNEL } : {});
  try {
    const context = await browser.newContext(storageState ? { storageState } : {});
    const page = await context.newPage();
    const site = new URL(list[0]);
    const firstParty = (host) => host === site.hostname || host.endsWith("." + site.hostname.replace(/^www\./, ""));

    let current = "(login)";
    const thirdParty = new Map(); // host -> { count, types:Set, pages:Set }
    page.on("request", (req) => {
      let host;
      try { host = new URL(req.url()).hostname; } catch { return; }
      if (!host || firstParty(host)) return;
      const e = thirdParty.get(host) ?? { count: 0, types: new Set(), pages: new Set() };
      e.count++; e.types.add(req.resourceType()); e.pages.add(current);
      thirdParty.set(host, e);
    });

    if (login) await login(page, context);

    const max = Math.max(list.length, Number(crawl) || 0);
    const queue = [...list];
    const seen = new Set(queue);
    const pages = [];
    const localKeys = new Set(), sessionKeys = new Set();
    while (queue.length && pages.length < max) {
      const url = queue.shift();
      current = url;
      const res = await page.goto(url, { waitUntil: "load" });
      await page.waitForTimeout(waitMs);
      const storage = await page.evaluate(() => ({ localStorage: Object.keys(localStorage), sessionStorage: Object.keys(sessionStorage) }));
      storage.localStorage.forEach((k) => localKeys.add(k));
      storage.sessionStorage.forEach((k) => sessionKeys.add(k));
      pages.push({ url, status: res ? res.status() : null, finalUrl: page.url() });
      if (crawl) {
        const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.href));
        for (const link of sameOriginLinks(hrefs, site.origin)) {
          // Don't follow sign-out links: they would end the session the login step created.
          if (SIGN_OUT.test(new URL(link).pathname)) continue;
          if (!seen.has(link)) { seen.add(link); queue.push(link); }
        }
      }
    }

    const cookies = (await context.cookies()).map((c) => ({
      name: c.name,
      domain: c.domain,
      party: firstParty(c.domain.replace(/^\./, "")) ? "first" : "third",
      expires: c.expires > 0 ? new Date(c.expires * 1000).toISOString().slice(0, 10) : "session",
      httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite,
    }));
    return {
      url: list[0],
      pages,
      cookies,
      localStorage: [...localKeys].sort(),
      sessionStorage: [...sessionKeys].sort(),
      thirdPartyHosts: [...thirdParty].map(([host, e]) => ({ host, requests: e.count, types: [...e.types].sort(), pages: [...e.pages] }))
        .sort((a, b) => a.host.localeCompare(b.host)),
    };
  } finally {
    await browser.close();
  }
}

/** Parse the command line: positional URLs plus flags. Exported for tests. */
export function parseArgs(argv) {
  const opts = { urls: [], waitMs: 3000, json: false, crawl: 0, inventory: null, storageState: null, login: null };
  const value = (i, flag) => {
    if (i + 1 >= argv.length) throw new Error(`${flag} needs a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") opts.json = true;
    else if (a === "--wait") opts.waitMs = Number(value(i++, a));
    else if (a === "--crawl") {
      const n = Number(argv[i + 1]);
      if (Number.isInteger(n) && n > 0) { opts.crawl = n; i++; } else opts.crawl = 20;
    }
    else if (a === "--inventory") opts.inventory = value(i++, a);
    else if (a === "--storage-state") opts.storageState = value(i++, a);
    else if (a === "--login") opts.login = value(i++, a);
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else opts.urls.push(a);
  }
  return opts;
}

function print(r) {
  console.log(`\nPrivacy audit: ${r.url}${r.pages.length > 1 ? ` (${r.pages.length} pages)` : ""}\n`);
  if (r.pages.length > 1) for (const p of r.pages) console.log(`  page ${p.status ?? "?"} ${p.url}`);
  console.log(`Cookies (${r.cookies.length})`);
  for (const c of r.cookies) console.log(`  ${c.party.padEnd(5)} ${c.name}  @${c.domain}  expires:${c.expires}  ${c.secure ? "Secure " : ""}${c.httpOnly ? "HttpOnly " : ""}SameSite=${c.sameSite}`);
  console.log(`\nlocalStorage: ${r.localStorage.join(", ") || "(none)"}`);
  console.log(`sessionStorage: ${r.sessionStorage.join(", ") || "(none)"}`);
  console.log(`\nThird-party hosts contacted (${r.thirdPartyHosts.length})`);
  for (const h of r.thirdPartyHosts) console.log(`  ${h.host}  (${h.requests} requests: ${h.types.join(", ")}; on ${h.pages.join(", ")})`);
  console.log(`\nEvery third-party host receives the visitor's IP address. Each one must be named (or described by`);
  console.log(`category and country) in your privacy policy, or removed. Non-essential cookies/storage need consent.\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const usage = "usage: node audit.mjs <url> [more urls] [--crawl [N]] [--storage-state file] [--login script.mjs] [--wait ms] [--json] [--inventory file]";
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`${e.message}\n${usage}`); process.exit(1); }
  if (!opts.urls.length) { console.error(usage); process.exit(1); }
  // Read the inventory and the login hook before launching the browser, so a bad path fails fast.
  const allowed = opts.inventory ? allowedHostsFromInventory(JSON.parse(readFileSync(opts.inventory, "utf8"))) : null;
  let login;
  if (opts.login) {
    const mod = await import(pathToFileURL(resolve(opts.login)).href);
    login = mod.default ?? mod.login;
    if (typeof login !== "function") { console.error(`${opts.login} must export a default async function (page, context)`); process.exit(1); }
  }
  const r = await audit(opts.urls, { waitMs: opts.waitMs, crawl: opts.crawl, storageState: opts.storageState ?? undefined, login });
  opts.json ? console.log(JSON.stringify(r, null, 2)) : print(r);
  if (allowed) {
    const extra = unlistedHosts(r, allowed);
    if (extra.length) {
      console.error(`Third-party hosts not in the inventory (${extra.length}): ${extra.join(", ")}`);
      for (const host of extra) console.error(`  ${host} on ${r.thirdPartyHosts.find((h) => h.host === host).pages.join(", ")}`);
      console.error("Add each one to the inventory (and the privacy policy) or remove it from the page.");
      process.exitCode = 1;
    } else {
      console.error(`Every third-party host is in the inventory (${r.pages.length} page(s) checked).`);
    }
  }
}
