import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { audit } from "../audit.mjs";

// Own ports (4597/4598). /account is only reachable with the session cookie, and only it embeds the "third party" 127.0.0.1:4598.
const AUDIT = fileURLToPath(new URL("../audit.mjs", import.meta.url));
const BASE = "http://localhost:4597";
let a, b, dir;
before(() => {
  a = createServer((req, res) => {
    const path = new URL(req.url, BASE).pathname;
    const signedIn = /(?:^|;\s*)sid=ok(?:;|$)/.test(req.headers.cookie ?? "");
    res.setHeader("content-type", "text/html");
    if (path === "/login" && req.method === "POST") {
      res.statusCode = 303;
      res.setHeader("set-cookie", "sid=ok; Path=/; HttpOnly; SameSite=Lax");
      res.setHeader("location", "/account");
      return res.end();
    }
    if (path === "/logout") { res.setHeader("set-cookie", "sid=; Path=/; Max-Age=0"); return res.end("signed out"); }
    if (path === "/login") return res.end(`<!DOCTYPE html><form method="post" action="/login"><button>Sign in</button></form>`);
    if (path.startsWith("/account") && !signedIn) { res.statusCode = 302; res.setHeader("location", "/login"); return res.end(); }
    if (path === "/account") return res.end(`<!DOCTYPE html><link rel="stylesheet" href="http://127.0.0.1:4598/chat.css"><a href="/account/billing">billing</a> <a href="/logout">sign out</a>`);
    if (path === "/account/billing") return res.end(`<!DOCTYPE html><p>billing</p>`);
    res.statusCode = 404; res.end();
  }).listen(4597);
  b = createServer((req, res) => { res.setHeader("content-type", "text/css"); res.end("body{}"); }).listen(4598);
  dir = mkdtempSync(join(tmpdir(), "login-"));
});
after(() => { a.close(); b.close(); rmSync(dir, { recursive: true, force: true }); });

const signIn = async (page) => {
  await page.goto(`${BASE}/login`);
  await Promise.all([page.waitForURL(`${BASE}/account`), page.click("button")]);
};

test("without signing in, the account page redirects and nothing third party is seen", async () => {
  const r = await audit(`${BASE}/account`, { waitMs: 100 });
  assert.equal(r.pages[0].finalUrl, `${BASE}/login`);
  assert.deepEqual(r.thirdPartyHosts, []);
});

test("a login hook runs first, so post-login pages (and their crawl, minus sign-out links) are audited", async () => {
  const r = await audit(`${BASE}/account`, { waitMs: 100, crawl: 5, login: signIn });
  assert.deepEqual(r.pages.map((p) => p.finalUrl), [`${BASE}/account`, `${BASE}/account/billing`]);
  assert.ok(r.pages.every((p) => p.status === 200));
  assert.deepEqual(r.thirdPartyHosts.map((h) => h.host), ["127.0.0.1"]);
  const sid = r.cookies.find((c) => c.name === "sid");
  assert.ok(sid && sid.httpOnly && sid.party === "first", "the session cookie is reported with its flags");
});

test("a saved storageState file signs the audit in", async () => {
  const state = join(dir, "state.json");
  writeFileSync(state, JSON.stringify({
    cookies: [{ name: "sid", value: "ok", domain: "localhost", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }],
    origins: [],
  }));
  const r = await audit(`${BASE}/account`, { waitMs: 100, storageState: state });
  assert.equal(r.pages[0].finalUrl, `${BASE}/account`);
  assert.deepEqual(r.thirdPartyHosts.map((h) => h.host), ["127.0.0.1"]);
});

test("--login loads a hook script from the command line", async () => {
  const hook = join(dir, "login.mjs");
  writeFileSync(hook, `export default async (page) => {
  await page.goto(${JSON.stringify(`${BASE}/login`)});
  await Promise.all([page.waitForURL(${JSON.stringify(`${BASE}/account`)}), page.click("button")]);
};\n`);
  const out = await new Promise((resolve) => execFile(process.execPath, [AUDIT, `${BASE}/account`, "--login", hook, "--wait", "100", "--json"],
    (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr })));
  assert.equal(out.code, 0, out.stderr);
  const r = JSON.parse(out.stdout);
  assert.equal(r.pages[0].finalUrl, `${BASE}/account`);
  assert.deepEqual(r.thirdPartyHosts.map((h) => h.host), ["127.0.0.1"]);
});
