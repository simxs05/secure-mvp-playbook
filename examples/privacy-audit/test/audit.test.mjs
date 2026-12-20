import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { audit } from "../audit.mjs";

// First party: localhost:4591. "Third party": 127.0.0.1:4592 (different host, like a font CDN).
let a, b;
before(async () => {
  const html = readFileSync(new URL("./fixture/index.html", import.meta.url));
  a = createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end(html); }).listen(4591);
  b = createServer((req, res) => { res.setHeader("content-type", "text/css"); res.end("body{}"); }).listen(4592);
});
after(() => { a.close(); b.close(); });

test("finds cookies, storage and third-party hosts", async () => {
  const r = await audit("http://localhost:4591/", { waitMs: 500 });
  const pref = r.cookies.find((c) => c.name === "pref");
  assert.ok(pref, "cookie set by the page is reported");
  assert.equal(pref.party, "first");
  assert.notEqual(pref.expires, "session");
  assert.deepEqual(r.localStorage, ["nl_dismissed"]);
  assert.deepEqual(r.thirdPartyHosts.map((h) => h.host), ["127.0.0.1"]);
  assert.deepEqual(r.thirdPartyHosts[0].types, ["stylesheet"]);
});
