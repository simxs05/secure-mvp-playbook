// Browser tests for the consent example. Playwright comes from examples/privacy-audit
// (same pinned version, one browser install): run `npm ci` and `npx playwright install chromium` there first.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";

const require = createRequire(new URL("../../privacy-audit/package.json", import.meta.url));
const { chromium } = require("playwright");

// First party: localhost:4601. "Third party" analytics host: 127.0.0.1:4602 (a different host).
const FIRST = "http://localhost:4601/";
const THIRD_HOST = "127.0.0.1:4602";
const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

let site, tracker, browser;
before(async () => {
  site = createServer((req, res) => {
    const path = new URL(req.url, FIRST).pathname;
    const name = path === "/" ? "index.html" : path.slice(1);
    if (!["index.html", "consent.js", "main.js", "consent.css"].includes(name)) { res.statusCode = 404; return res.end(); }
    let body = file(name);
    if (name === "index.html") body = body.replace("https://analytics.example.com/script.js", `http://${THIRD_HOST}/script.js`);
    res.setHeader("content-type", TYPES[name.slice(name.lastIndexOf("."))]);
    res.end(body);
  }).listen(4601);
  // The "analytics" script sets a first-party cookie when it runs, like most analytics tags.
  tracker = createServer((req, res) => {
    res.setHeader("content-type", "text/javascript");
    res.end('document.cookie = "_demo_id=abc; path=/; max-age=86400"; window.__analyticsLoaded = true;');
  }).listen(4602);
  browser = await chromium.launch(process.env.AUDIT_CHANNEL ? { channel: process.env.AUDIT_CHANNEL } : {});
});
after(async () => { await browser?.close(); site.close(); tracker.close(); });

async function open({ gpc = false, width = 1280, height = 800, init } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  if (gpc) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }));
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const thirdParty = [];
  page.on("request", (r) => { if (new URL(r.url()).hostname !== "localhost") thirdParty.push(r.url()); });
  await page.goto(FIRST, { waitUntil: "load" });
  await page.waitForTimeout(300);
  return { context, page, thirdParty };
}
const record = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("consent.v1")));

test("before any choice: banner shown, no third-party request, no cookie", async () => {
  const { context, page, thirdParty } = await open();
  assert.equal(await page.isVisible("#consent-banner"), true);
  assert.deepEqual(thirdParty, []);
  assert.deepEqual(await context.cookies(), []);
  assert.equal(await page.isChecked("input[name=analytics]"), false, "no pre-ticked boxes");
  assert.equal(await page.isChecked("input[name=marketing]"), false, "no pre-ticked boxes");
  await context.close();
});

test("after Reject all: still no third-party request and no cookie, choice recorded with version and time", async () => {
  const { context, page, thirdParty } = await open();
  await page.click("#consent-reject");
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible("#consent-banner"), false);
  assert.deepEqual(thirdParty, []);
  assert.deepEqual(await context.cookies(), []);
  const r = await record(page);
  assert.deepEqual(r.categories, { analytics: false, marketing: false });
  assert.equal(r.version, "2026-12-01");
  assert.ok(!Number.isNaN(Date.parse(r.timestamp)));
  await context.close();
});

test("after Accept all the gated script loads; withdrawing removes it and its cookie on reload", async () => {
  const { context, page, thirdParty } = await open();
  await page.click("#consent-accept");
  await page.waitForFunction(() => window.__analyticsLoaded === true);
  assert.ok(thirdParty.some((u) => new URL(u).host === THIRD_HOST), "analytics script requested after opt-in");
  assert.ok((await context.cookies()).some((c) => c.name === "_demo_id"));

  // Withdraw from the always-visible link, then reload.
  assert.equal(await page.isVisible("#consent-settings-link"), true);
  await page.click("#consent-settings-link");
  assert.equal(await page.isChecked("input[name=analytics]"), true, "settings show the current choice");
  thirdParty.length = 0;
  await Promise.all([page.waitForEvent("load"), page.click("#consent-reject")]);
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.deepEqual(thirdParty, [], "no analytics request after withdrawal");
  assert.equal(await page.evaluate(() => window.__analyticsLoaded), undefined);
  assert.deepEqual((await context.cookies()).map((c) => c.name), [], "analytics cookie removed");
  assert.deepEqual((await record(page)).categories, { analytics: false, marketing: false });
  await context.close();
});

test("granular choice: analytics only loads analytics, not marketing", async () => {
  const { context, page, thirdParty } = await open();
  await page.click("summary");
  await page.check("input[name=analytics]");
  await page.click("#consent-form button[type=submit]");
  await page.waitForFunction(() => window.__analyticsLoaded === true);
  assert.equal(thirdParty.filter((u) => new URL(u).hostname === "ads.example.net").length, 0);
  assert.deepEqual((await record(page)).categories, { analytics: true, marketing: false });
  await context.close();
});

test("Global Privacy Control is treated as Reject all", async () => {
  const { context, page, thirdParty } = await open({ gpc: true });
  assert.equal(await page.isVisible("#consent-banner"), false, "no banner: the browser already said no");
  assert.deepEqual(thirdParty, []);
  assert.deepEqual(await context.cookies(), []);
  const r = await record(page);
  assert.equal(r.source, "gpc");
  assert.deepEqual(r.categories, { analytics: false, marketing: false });
  await page.click("#consent-settings-link");
  await page.click("#consent-accept");
  await page.waitForTimeout(300);
  assert.deepEqual(thirdParty, [], "Accept all cannot override GPC");
  await context.close();
});

test("a new policy version asks again and loads nothing until then", async () => {
  const old = JSON.stringify({ version: "2025-01-01", timestamp: "2025-01-01T00:00:00.000Z", source: "accept-all", categories: { analytics: true, marketing: true } });
  const { context, page, thirdParty } = await open({ init: `localStorage.getItem("consent.v1") || localStorage.setItem("consent.v1", ${JSON.stringify(old)})` });
  assert.equal(await page.isVisible("#consent-banner"), true);
  assert.deepEqual(thirdParty, []);
  assert.deepEqual(await context.cookies(), []);
  await context.close();
});

test("Reject all and Accept all are equally prominent and visible without scrolling at 375px", async () => {
  const { context, page } = await open({ width: 375, height: 667 });
  const style = (sel) => page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return { width: Math.round(r.width), height: Math.round(r.height), fontWeight: s.fontWeight, fontSize: s.fontSize,
      color: s.color, background: s.backgroundColor, inViewport: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth };
  });
  const reject = await style("#consent-reject");
  const accept = await style("#consent-accept");
  assert.deepEqual(reject, accept);
  assert.equal(reject.inViewport, true);
  assert.ok(reject.width >= 44 && reject.height >= 44, "large enough to tap");
  await context.close();
});

test("withdrawing also removes a cookie the tag set on the parent domain (www.example.com -> example.com)", async () => {
  // Served from https://www.example.com through Playwright routing (no network), like a real site whose
  // analytics tag sets _demo_id with Domain=example.com (Google Analytics' cookie_domain "auto" does this).
  const context = await browser.newContext();
  await context.route("https://www.example.com/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const name = path === "/" ? "index.html" : path.slice(1);
    if (!["index.html", "consent.js", "main.js", "consent.css"].includes(name)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[name.slice(name.lastIndexOf("."))], body: file(name) });
  });
  await context.route("https://analytics.example.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: 'document.cookie = "_demo_id=abc; domain=example.com; path=/; max-age=86400"; window.__analyticsLoaded = true;' }),
  );
  await context.route("https://ads.example.net/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  const page = await context.newPage();
  await page.goto("https://www.example.com/", { waitUntil: "load" });
  await page.click("#consent-accept");
  await page.waitForFunction(() => window.__analyticsLoaded === true);
  const before = (await context.cookies()).filter((c) => c.name === "_demo_id");
  assert.deepEqual(before.map((c) => c.domain), [".example.com"], "the tag set its cookie on the parent domain");

  await page.click("#consent-settings-link");
  await Promise.all([page.waitForEvent("load"), page.click("#consent-reject")]);
  assert.deepEqual((await context.cookies()).filter((c) => c.name === "_demo_id"), [], "parent-domain cookie removed on withdrawal");
  await context.close();
});

test("cookieDomains lists the host and each parent, never a bare top-level label", async () => {
  const { cookieDomains } = await import("../consent.js");
  assert.deepEqual(cookieDomains("www.shop.example.co.uk"), ["www.shop.example.co.uk", "shop.example.co.uk", "example.co.uk", "co.uk"]);
  assert.deepEqual(cookieDomains("localhost"), []);
  assert.deepEqual(cookieDomains("127.0.0.1"), ["127.0.0.1"]);
  assert.deepEqual(cookieDomains("www.example.com", "example.com"), ["www.example.com", "example.com"]);
  assert.deepEqual(cookieDomains("app.example.com", "tracking.example.org"), ["app.example.com", "example.com", "tracking.example.org"]);
});
