import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { audit, parseArgs, sameOriginLinks } from "../audit.mjs";

// Own ports (4595/4596). First party: localhost:4595 with three pages; only /b embeds the "third party" 127.0.0.1:4596.
const AUDIT = fileURLToPath(new URL("../audit.mjs", import.meta.url));
const BASE = "http://localhost:4595";
const PAGES = {
  "/": `<a href="/a">A</a> <a href="/b#top">B</a> <a href="http://127.0.0.1:4596/elsewhere">off-site, not crawled</a> <a href="mailto:x@example.com">mail</a>`,
  "/a": `<a href="/">home</a><script>localStorage.setItem("seen_a", "1")</script>`,
  "/b": `<link rel="stylesheet" href="http://127.0.0.1:4596/font.css"><a href="/a">A</a>`,
};
let a, b, dir;
before(() => {
  a = createServer((req, res) => {
    const body = PAGES[new URL(req.url, BASE).pathname];
    res.statusCode = body ? 200 : 404;
    res.setHeader("content-type", "text/html");
    res.end(`<!DOCTYPE html><meta charset="utf-8">${body ?? "not found"}`);
  }).listen(4595);
  b = createServer((req, res) => { res.setHeader("content-type", "text/css"); res.end("body{}"); }).listen(4596);
  dir = mkdtempSync(join(tmpdir(), "multipage-"));
});
after(() => { a.close(); b.close(); rmSync(dir, { recursive: true, force: true }); });

function cli(args) {
  return new Promise((resolve) => execFile(process.execPath, [AUDIT, ...args], (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr })));
}

test("keeps same-origin http(s) links only, without fragments", () => {
  assert.deepEqual(
    sameOriginLinks(["/a", "/b#top", "/b", "http://127.0.0.1:4596/x", "mailto:x@example.com", "javascript:void 0", "http://localhost:4595.evil.test/"], BASE),
    [`${BASE}/a`, `${BASE}/b`],
  );
});

test("parses URLs and flags; --crawl without a number means 20", () => {
  const o = parseArgs(["https://a.test/", "https://a.test/b", "--crawl", "--json", "--login", "l.mjs"]);
  assert.deepEqual(o.urls, ["https://a.test/", "https://a.test/b"]);
  assert.equal(o.crawl, 20);
  assert.equal(o.login, "l.mjs");
  assert.equal(parseArgs(["https://a.test/", "--crawl", "5"]).crawl, 5);
  assert.throws(() => parseArgs(["https://a.test/", "--storage-state"]), /needs a value/);
  assert.throws(() => parseArgs(["https://a.test/", "--bogus"]), /unknown option/);
});

test("a crawl visits every same-origin page and says which page contacted the third party", async () => {
  const r = await audit(`${BASE}/`, { crawl: 10, waitMs: 100 });
  assert.deepEqual(r.pages.map((p) => p.url).sort(), [`${BASE}/`, `${BASE}/a`, `${BASE}/b`]);
  assert.deepEqual(r.thirdPartyHosts.map((h) => h.host), ["127.0.0.1"], "the off-site link is not followed, only /b's stylesheet counts");
  assert.deepEqual(r.thirdPartyHosts[0].pages, [`${BASE}/b`]);
  assert.deepEqual(r.localStorage, ["seen_a"], "storage keys are collected across pages");
});

test("a list of URLs is audited as given, and --crawl N caps the page count", async () => {
  const listed = await audit([`${BASE}/`, `${BASE}/a`], { waitMs: 100 });
  assert.deepEqual(listed.pages.map((p) => p.url), [`${BASE}/`, `${BASE}/a`]);
  assert.deepEqual(listed.thirdPartyHosts, []);
  const capped = await audit(`${BASE}/`, { crawl: 2, waitMs: 100 });
  assert.equal(capped.pages.length, 2);
});

test("the inventory check covers every crawled page, not just the first", async () => {
  const inv = join(dir, "inv.json");
  writeFileSync(inv, JSON.stringify({ thirdPartyHosts: [] }));
  const single = await cli([`${BASE}/`, "--wait", "100", "--json", "--inventory", inv]);
  assert.equal(single.code, 0, "the home page alone contacts no third party");
  const crawled = await cli([`${BASE}/`, "--crawl", "10", "--wait", "100", "--json", "--inventory", inv]);
  assert.equal(crawled.code, 1, crawled.stderr);
  assert.match(crawled.stderr, /not in the inventory \(1\): 127\.0\.0\.1/);
  assert.match(crawled.stderr, /127\.0\.0\.1 on http:\/\/localhost:4595\/b/);
  assert.equal(JSON.parse(crawled.stdout).pages.length, 3, "--json output stays parseable");
});
