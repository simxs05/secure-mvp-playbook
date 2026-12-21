import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { allowedHostsFromInventory, hostAllowed, unlistedHosts } from "../audit.mjs";

// Own ports, so this file can run in parallel with audit.test.mjs (4591/4592).
// First party: localhost:4593. "Third party": 127.0.0.1:4594, a different host, like a font CDN.
const AUDIT = fileURLToPath(new URL("../audit.mjs", import.meta.url));
let a, b, dir;
before(async () => {
  const html = readFileSync(new URL("./fixture/index.html", import.meta.url), "utf8").replace("127.0.0.1:4592", "127.0.0.1:4594");
  a = createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end(html); }).listen(4593);
  b = createServer((req, res) => { res.setHeader("content-type", "text/css"); res.end("body{}"); }).listen(4594);
  dir = mkdtempSync(join(tmpdir(), "inventory-"));
});
after(() => { a.close(); b.close(); rmSync(dir, { recursive: true, force: true }); });

function runAudit(inventory) {
  const file = join(dir, `inv-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, JSON.stringify(inventory));
  return new Promise((resolve) => {
    execFile(process.execPath, [AUDIT, "http://localhost:4593/", "--wait", "300", "--json", "--inventory", file], (err, stdout, stderr) =>
      resolve({ code: err ? err.code : 0, stdout, stderr }));
  });
}

test("matches exact hosts and *. wildcards, nothing looser", () => {
  assert.equal(hostAllowed("challenges.cloudflare.com", "challenges.cloudflare.com"), true);
  assert.equal(hostAllowed("Challenges.Cloudflare.com.", "challenges.cloudflare.com"), true);
  assert.equal(hostAllowed("evil-challenges.cloudflare.com", "challenges.cloudflare.com"), false);
  assert.equal(hostAllowed("abc.supabase.co", "*.supabase.co"), true);
  assert.equal(hostAllowed("a.b.supabase.co", "*.supabase.co"), true);
  assert.equal(hostAllowed("supabase.co", "*.supabase.co"), false);
  assert.equal(hostAllowed("evilsupabase.co", "*.supabase.co"), false);
  assert.equal(hostAllowed("supabase.co.evil.com", "*.supabase.co"), false);

  const inventory = {
    thirdPartyHosts: [
      { host: "*.supabase.co", contactedFrom: ["browser"] },
      { host: "api.resend.com", contactedFrom: ["server"] },
    ],
  };
  const allowed = allowedHostsFromInventory(inventory);
  assert.deepEqual(allowed, ["*.supabase.co"], "server-only hosts do not allow browser requests");
  const result = { thirdPartyHosts: [{ host: "x.supabase.co" }, { host: "api.resend.com" }, { host: "fonts.example.net" }] };
  assert.deepEqual(unlistedHosts(result, allowed), ["api.resend.com", "fonts.example.net"]);
});

test("fails on a third-party host that is not in the inventory", async () => {
  const missing = await runAudit({ thirdPartyHosts: [{ host: "127.0.0.1", contactedFrom: ["server"] }] });
  assert.equal(missing.code, 1, missing.stderr);
  assert.match(missing.stderr, /not in the inventory \(1\): 127\.0\.0\.1/);
  assert.deepEqual(JSON.parse(missing.stdout).thirdPartyHosts.map((h) => h.host), ["127.0.0.1"], "--json output stays parseable");

  const listed = await runAudit({ thirdPartyHosts: [{ host: "127.0.0.1", contactedFrom: ["browser"] }] });
  assert.equal(listed.code, 0, listed.stderr);
  assert.match(listed.stderr, /Every third-party host is in the inventory/);
});
