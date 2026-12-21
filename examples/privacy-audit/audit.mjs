#!/usr/bin/env node
/**
 * Privacy audit: load a page in a real browser and list what it actually does to the visitor.
 *   node audit.mjs https://your-site.com [--wait 4000] [--json] [--inventory ../../security/data-inventory.json]
 * Reports: cookies (first/third party, expiry, flags), localStorage/sessionStorage keys,
 * and every third-party host the page contacted (fonts, analytics, embeds...).
 * Use the output to write the "Cookies" and "Who receives data" sections of your privacy policy,
 * and re-run it before every release: if the list changes, the policy must change too.
 * With --inventory, it exits 1 if the page contacted any third-party host that the inventory does not
 * list for the browser (see security/data-inventory.json).
 */
import { readFileSync } from "node:fs";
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

export async function audit(url, { waitMs = 3000 } = {}) {
  // AUDIT_CHANNEL=chrome uses your installed Chrome instead of downloading a browser.
  const browser = await chromium.launch(process.env.AUDIT_CHANNEL ? { channel: process.env.AUDIT_CHANNEL } : {});
  const context = await browser.newContext();
  const page = await context.newPage();
  const site = new URL(url);
  const firstParty = (host) => host === site.hostname || host.endsWith("." + site.hostname.replace(/^www\./, ""));

  const thirdParty = new Map(); // host -> { count, types:Set }
  page.on("request", (req) => {
    let host;
    try { host = new URL(req.url()).hostname; } catch { return; }
    if (!host || firstParty(host)) return;
    const e = thirdParty.get(host) ?? { count: 0, types: new Set() };
    e.count++; e.types.add(req.resourceType());
    thirdParty.set(host, e);
  });

  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(waitMs);

  const cookies = (await context.cookies()).map((c) => ({
    name: c.name,
    domain: c.domain,
    party: firstParty(c.domain.replace(/^\./, "")) ? "first" : "third",
    expires: c.expires > 0 ? new Date(c.expires * 1000).toISOString().slice(0, 10) : "session",
    httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite,
  }));
  const storage = await page.evaluate(() => ({
    localStorage: Object.keys(localStorage),
    sessionStorage: Object.keys(sessionStorage),
  }));
  await browser.close();
  return {
    url,
    cookies,
    ...storage,
    thirdPartyHosts: [...thirdParty].map(([host, e]) => ({ host, requests: e.count, types: [...e.types].sort() }))
      .sort((a, b) => a.host.localeCompare(b.host)),
  };
}

function print(r) {
  console.log(`\nPrivacy audit: ${r.url}\n`);
  console.log(`Cookies (${r.cookies.length})`);
  for (const c of r.cookies) console.log(`  ${c.party.padEnd(5)} ${c.name}  @${c.domain}  expires:${c.expires}  ${c.secure ? "Secure " : ""}${c.httpOnly ? "HttpOnly " : ""}SameSite=${c.sameSite}`);
  console.log(`\nlocalStorage: ${r.localStorage.join(", ") || "(none)"}`);
  console.log(`sessionStorage: ${r.sessionStorage.join(", ") || "(none)"}`);
  console.log(`\nThird-party hosts contacted (${r.thirdPartyHosts.length})`);
  for (const h of r.thirdPartyHosts) console.log(`  ${h.host}  (${h.requests} requests: ${h.types.join(", ")})`);
  console.log(`\nEvery third-party host receives the visitor's IP address. Each one must be named (or described by`);
  console.log(`category and country) in your privacy policy, or removed. Non-essential cookies/storage need consent.\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [url, ...rest] = process.argv.slice(2);
  if (!url) { console.error("usage: node audit.mjs <url> [--wait ms] [--json] [--inventory file]"); process.exit(1); }
  const w = rest.indexOf("--wait");
  const inv = rest.indexOf("--inventory");
  // Read the inventory before launching the browser, so a bad path fails fast.
  const allowed = inv >= 0 ? allowedHostsFromInventory(JSON.parse(readFileSync(rest[inv + 1], "utf8"))) : null;
  const r = await audit(url, { waitMs: w >= 0 ? Number(rest[w + 1]) : 3000 });
  rest.includes("--json") ? console.log(JSON.stringify(r, null, 2)) : print(r);
  if (allowed) {
    const extra = unlistedHosts(r, allowed);
    if (extra.length) {
      console.error(`Third-party hosts not in the inventory (${extra.length}): ${extra.join(", ")}`);
      console.error("Add each one to the inventory (and the privacy policy) or remove it from the page.");
      process.exitCode = 1;
    } else {
      console.error("Every third-party host is in the inventory.");
    }
  }
}
