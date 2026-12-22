import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import {
  assertSafe,
  CHECKS,
  cookieProblems,
  DEFAULT_PATHS,
  hstsMaxAge,
  main,
  parseArgs,
  parseBaseUrl,
  runCanary,
  scriptSrcProblems,
  send,
  UnsafeRequest,
} from "../canary.mjs";

/** Mirrors the example Worker's headers (examples/worker/src/headers.ts). */
const GOOD_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  Server: "cloudflare",
};

function goodApp(req, res) {
  const send = (status, body, extra = {}) => {
    res.writeHead(status, { ...GOOD_HEADERS, ...extra });
    res.end(JSON.stringify(body));
  };
  const route = `${req.method} ${req.url}`;
  if (req.method === "TRACE") return send(405, { error: "method_not_allowed" });
  if (route === "GET /healthz") return send(200, { ok: true, db: "ok" }, { "Set-Cookie": "__Host-pref=1; Path=/; Secure; HttpOnly; SameSite=Strict" });
  if (route === "POST /api/webhooks/email") return send(400, { error: "bad_signature" });
  if (route === "POST /api/admin/logout") return send(req.headers["sec-fetch-site"] === "cross-site" ? 403 : 401, { error: "csrf" });
  return send(404, { error: "not_found" }); // decoy paths answer exactly like this
}

function badApp(req, res) {
  const headers = {
    "Content-Type": "application/json",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'",
    "Strict-Transport-Security": "max-age=300",
    "X-Powered-By": "Express",
    Server: "nginx/1.25.3",
  };
  const send = (status, body, extra = {}) => {
    res.writeHead(status, { ...headers, ...extra });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
  if (req.method === "TRACE") return send(200, `TRACE / HTTP/1.1\r\nx-canary-trace: ${req.headers["x-canary-trace"]}\r\n`, { "Content-Type": "message/http" });
  if (req.url === "/healthz") return send(200, { ok: true, db: "ok", version: "1.4.2", region: "fra1" }, { "Set-Cookie": "sid=abc; Path=/" });
  if (req.url === "/api/webhooks/email") return send(200, { ok: true });
  if (req.url === "/api/admin/logout") return send(200, { ok: true });
  if (req.url === "/.env") return send(403, "Forbidden");
  return send(404, { error: "not_found" });
}

async function listen(handler) {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      handler(req, res);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, seen, base: new URL(`http://127.0.0.1:${server.address().port}`) };
}

const byId = (results) => Object.fromEntries(results.map((r) => [r.id, r]));

describe("runtime canary against a well-configured stub", () => {
  let s;
  before(async () => (s = await listen(goodApp)));
  after(() => s.server.close());

  it("passes every probe", async () => {
    const results = await runCanary(s.base);
    assert.equal(results.length, CHECKS.length);
    assert.deepEqual(results.filter((r) => r.status !== "pass").map((r) => `${r.id}: ${r.actual}`), []);
  });

  it("sends only the documented harmless requests", async () => {
    s.seen.length = 0;
    await runCanary(s.base);
    const sent = s.seen.map((r) => `${r.method} ${r.url.startsWith("/canary-") ? "/canary-*" : r.url}`).sort();
    assert.deepEqual(sent, ["GET /.env", "GET /canary-*", "GET /healthz", "POST /api/admin/logout", "POST /api/webhooks/email", "TRACE /"]);
    for (const r of s.seen) {
      assert.equal(r.headers.cookie, undefined, "never sends a cookie");
      assert.equal(r.headers.authorization, undefined, "never sends credentials");
    }
    const webhook = s.seen.find((r) => r.url === "/api/webhooks/email");
    assert.equal(webhook.body, '{"type":"canary.probe"}');
    assert.ok(!Object.keys(webhook.headers).some((h) => /signature|svix|webhook-id/.test(h)));
    const csrf = s.seen.find((r) => r.url === "/api/admin/logout");
    assert.equal(csrf.headers["sec-fetch-site"], "cross-site");
    assert.equal(csrf.headers.origin, "https://canary.invalid");
  });

  it("main exits 0 and --skip leaves a probe out without sending it", async () => {
    s.seen.length = 0;
    const r = await main(["--skip", "canary.honeypot-404", "--json"], { env: { CANARY_BASE_URL: s.base.href } });
    assert.equal(r.code, 0, r.stdout);
    const out = JSON.parse(r.stdout);
    assert.ok(!out.results.some((x) => x.id === "canary.honeypot-404"));
    assert.ok(!s.seen.some((x) => x.url === "/.env"));
  });
});

describe("runtime canary against a misconfigured stub", () => {
  let s;
  before(async () => (s = await listen(badApp)));
  after(() => s.server.close());

  it("fails every probe", async () => {
    const r = byId(await runCanary(s.base));
    for (const c of CHECKS) assert.equal(r[c.id].status, "fail", `${c.id}: ${r[c.id].actual}`);
    assert.match(r["canary.csp-script-src"].actual, /unsafe-inline/);
    assert.match(r["canary.hsts"].actual, /max-age=300/);
    assert.match(r["canary.no-version-leak"].actual, /nginx\/1\.25\.3/);
    assert.match(r["canary.no-version-leak"].actual, /X-Powered-By/);
    assert.match(r["canary.cookies"].actual, /sid: no __Host- prefix, no Secure, no HttpOnly, no SameSite/);
    assert.match(r["canary.healthz-minimal"].actual, /version/);
    assert.match(r["canary.trace-disabled"].actual, /echoed/);
  });

  it("main exits 1", async () => {
    const r = await main([], { env: { CANARY_BASE_URL: s.base.href } });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL\s+high\s+canary\.webhook-unsigned-rejected/);
  });
});

describe("unknown is never pass", () => {
  it("an unreachable target is unknown everywhere; --strict exits 1", async () => {
    const s = await listen(goodApp);
    const base = s.base.href;
    await new Promise((r) => s.server.close(r));
    const results = await runCanary(new URL(base));
    assert.ok(results.every((r) => r.status === "unknown"), JSON.stringify(results.filter((r) => r.status !== "unknown")));
    assert.equal((await main([], { env: { CANARY_BASE_URL: base } })).code, 0);
    assert.equal((await main(["--strict"], { env: { CANARY_BASE_URL: base } })).code, 1);
  });

  it("routes that do not exist are unknown, and no cookies seen is unknown", async () => {
    const s = await listen((req, res) => {
      res.writeHead(req.url === "/healthz" ? 200 : 404, GOOD_HEADERS);
      res.end(req.url === "/healthz" ? '{"ok":true,"db":"ok"}' : '{"error":"not_found"}');
    });
    try {
      const r = byId(await runCanary(s.base));
      assert.equal(r["canary.webhook-unsigned-rejected"].status, "unknown");
      assert.equal(r["canary.cross-site-post-rejected"].status, "unknown");
      assert.equal(r["canary.cookies"].status, "unknown");
      assert.equal(r["canary.csp-script-src"].status, "pass");
    } finally {
      s.server.close();
    }
  });
});

describe("safety guard", () => {
  it("allows only GET anywhere, TRACE on /, and POST to the two probe paths", () => {
    assertSafe("GET", "/anything", DEFAULT_PATHS);
    assertSafe("TRACE", "/", DEFAULT_PATHS);
    assertSafe("POST", "/api/webhooks/email", DEFAULT_PATHS);
    assertSafe("POST", "/api/admin/logout", DEFAULT_PATHS);
    for (const [m, p] of [
      ["POST", "/api/subscribe"],
      ["POST", "/api/admin/export"],
      ["DELETE", "/healthz"],
      ["PUT", "/"],
      ["PATCH", "/"],
      ["TRACE", "/healthz"],
    ]) {
      assert.throws(() => assertSafe(m, p, DEFAULT_PATHS), UnsafeRequest, `${m} ${p}`);
    }
  });

  it("send() refuses an unsafe request before connecting", async () => {
    await assert.rejects(send(new URL("http://127.0.0.1:9"), "POST", "/api/subscribe"), UnsafeRequest);
    await assert.rejects(send(new URL("http://127.0.0.1:9"), "GET", "//evil.example/x"), UnsafeRequest);
  });

  it("requires https except for localhost, and no credentials in the URL", () => {
    assert.equal(parseBaseUrl("https://app.example.com/some/path").href, "https://app.example.com/");
    assert.equal(parseBaseUrl("http://127.0.0.1:8787").href, "http://127.0.0.1:8787/");
    assert.throws(() => parseBaseUrl("http://app.example.com"), /https/);
    assert.throws(() => parseBaseUrl("https://user:pw@app.example.com"), /credentials/);
    assert.throws(() => parseBaseUrl(""), /CANARY_BASE_URL/);
    assert.throws(() => parseBaseUrl("ftp://x.example"), /https/);
  });

  it("exits 2 on configuration errors", async () => {
    assert.equal((await main([], { env: {} })).code, 2);
    assert.equal((await main(["--bogus"], { env: { CANARY_BASE_URL: "https://a.example" } })).code, 2);
    assert.equal((await main(["--skip", "canary.nope"], { env: { CANARY_BASE_URL: "https://a.example" } })).code, 2);
    assert.equal((await main(["--webhook-path", "https://evil.example"], { env: { CANARY_BASE_URL: "https://a.example" } })).code, 2);
    assert.equal((await main([], { env: { CANARY_BASE_URL: "http://a.example" } })).code, 2);
  });

  it("custom probe paths are the only POST targets allowed", () => {
    const opts = parseArgs(["--webhook-path", "/hooks/stripe"], {});
    assertSafe("POST", "/hooks/stripe", opts.paths);
    assert.throws(() => assertSafe("POST", "/api/webhooks/email", opts.paths), UnsafeRequest);
  });
});

describe("header parsing", () => {
  it("reads the effective script policy", () => {
    assert.deepEqual(scriptSrcProblems("default-src 'none'; frame-ancestors 'none'"), []);
    assert.deepEqual(scriptSrcProblems("default-src 'self'; script-src 'self' 'nonce-abc'; style-src 'unsafe-inline'"), []);
    assert.deepEqual(scriptSrcProblems("default-src 'unsafe-inline'"), ["script policy allows 'unsafe-inline'"]);
    assert.deepEqual(scriptSrcProblems("script-src 'self' 'unsafe-eval'"), ["script policy allows 'unsafe-eval'"]);
    assert.deepEqual(scriptSrcProblems("frame-ancestors 'none'"), ["neither script-src nor default-src is set"]);
    assert.deepEqual(scriptSrcProblems(undefined), ["no Content-Security-Policy header"]);
  });

  it("reads HSTS max-age and cookie attributes", () => {
    assert.equal(hstsMaxAge("max-age=63072000; includeSubDomains"), 63072000);
    assert.equal(hstsMaxAge(undefined), null);
    assert.equal(cookieProblems("__Host-sid=x; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=60"), null);
    assert.match(cookieProblems("__Host-sid=x; Path=/; Secure; HttpOnly; SameSite=None"), /SameSite=None/);
    assert.match(cookieProblems("__Host-sid=x; Secure; HttpOnly; SameSite=Lax; Domain=example.com"), /has Domain/);
  });
});
