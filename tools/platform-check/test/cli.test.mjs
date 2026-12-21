import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { main, parseArgs } from "../platform-check.mjs";
import { ENV, fakeFetch, loadFixture, PLANTED_SECRETS, TOKENS } from "./helpers.mjs";

const NOW = String(Date.parse("2026-12-22T00:00:00Z"));
const ALL = { ...ENV.supabase, ...ENV.vercel, ...ENV.cloudflare, PLATFORM_CHECK_NOW: NOW };
const merge = (...names) => Object.assign({}, ...names.map(loadFixture));
const PASS = merge("supabase-pass", "vercel-pass", "cloudflare-pass");
const FAIL = merge("supabase-fail", "vercel-fail", "cloudflare-fail");

function noSecrets(text) {
  for (const t of [...TOKENS, ...PLANTED_SECRETS]) assert.ok(!text.includes(t), `leaked: ${t}`);
}

describe("platform-check CLI", () => {
  it("exits 0 when every check passes", async () => {
    const r = await main([], { env: ALL, fetchImpl: fakeFetch(PASS) });
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /35 pass, 0 fail, 0 unknown/);
    noSecrets(r.stdout);
  });

  it("exits 1 when a check fails, and prints the fix", async () => {
    const r = await main(["vercel"], { env: ALL, fetchImpl: fakeFetch(FAIL) });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL\s+high\s+vercel\.deployment-protection/);
    assert.match(r.stdout, /fix: .*Deployment Protection/);
    noSecrets(r.stdout);
  });

  it("skipped providers are unknown: exit 0 by default, exit 1 with --strict", async () => {
    const env = { ...ENV.vercel };
    let r = await main([], { env, fetchImpl: fakeFetch(PASS) });
    assert.equal(r.code, 0);
    assert.match(r.stdout, /UNKNOWN .*supabase\.auth\.site-url .*skipped/);
    assert.match(r.stdout, /7 pass, 0 fail, 28 unknown/);
    r = await main(["--strict"], { env, fetchImpl: fakeFetch(PASS) });
    assert.equal(r.code, 1);
  });

  it("exits 2 on configuration errors", async () => {
    const cases = [
      [["--nope"], ALL],
      [["--sarif"], ALL],
      [["supabase"], { SUPABASE_ACCESS_TOKEN: "x" }],
      [["supabase"], { ...ENV.supabase, SUPABASE_PROJECT_REF: "../../v1/organizations" }],
      [["cloudflare"], { ...ENV.cloudflare, CLOUDFLARE_ZONE_ID: "example.com" }],
      [["vercel"], { ...ENV.vercel, VERCEL_PROJECT_ID: "a/b?x=1" }],
    ];
    for (const [argv, env] of cases) {
      const f = fakeFetch(PASS);
      const r = await main(argv, { env, fetchImpl: f });
      assert.equal(r.code, 2, `${argv} ${JSON.stringify(Object.keys(env))}: ${r.stderr}`);
      assert.equal(f.calls.length, 0);
      noSecrets(r.stderr);
    }
  });

  it("--json prints every result with the documented fields", async () => {
    const r = await main(["cloudflare", "--json"], { env: ALL, fetchImpl: fakeFetch(FAIL) });
    const out = JSON.parse(r.stdout);
    assert.equal(out.tool, "platform-check");
    assert.deepEqual(out.providers, ["cloudflare"]);
    assert.equal(out.summary.fail, 10);
    for (const res of out.results) {
      assert.deepEqual(Object.keys(res).sort(), ["actual", "chapter", "doc", "expected", "fix", "id", "provider", "severity", "status", "title"]);
    }
  });

  it("--sarif writes valid SARIF 2.1.0 with rules, results for failures and unknowns, and locations", async () => {
    const written = {};
    const env = { ...ENV.supabase, PLATFORM_CHECK_NOW: NOW }; // vercel and cloudflare unknown
    const r = await main(["--sarif", "out.sarif"], { env, fetchImpl: fakeFetch(FAIL), writeFile: (f, d) => (written[f] = d) });
    assert.equal(r.code, 1);
    noSecrets(written["out.sarif"]);
    const sarif = JSON.parse(written["out.sarif"]);
    assert.equal(sarif.version, "2.1.0");
    assert.match(sarif.$schema, /sarif-2\.1\.0/);
    assert.equal(sarif.runs.length, 1);
    const { driver } = sarif.runs[0].tool;
    assert.equal(driver.name, "platform-check");
    assert.equal(driver.rules.length, 35);
    for (const rule of driver.rules) {
      assert.ok(rule.id && rule.shortDescription.text && rule.helpUri && rule.help.text);
      assert.ok(["error", "warning", "note"].includes(rule.defaultConfiguration.level));
      assert.match(rule.properties["security-severity"], /^\d+\.\d$/);
    }
    const results = sarif.runs[0].results;
    assert.equal(results.length, 35, "18 supabase failures + 17 unknowns; passes produce no result");
    for (const res of results) {
      assert.equal(driver.rules[res.ruleIndex].id, res.ruleId);
      assert.ok(["error", "warning", "note"].includes(res.level));
      assert.ok(res.message.text.length > 0);
      const loc = res.locations[0].physicalLocation;
      assert.match(loc.artifactLocation.uri, /^docs\/.+\.md$/);
      assert.equal(loc.region.startLine, 1);
    }
    const unknown = results.find((x) => x.ruleId === "vercel.deployment-protection");
    assert.equal(unknown.level, "note");
    assert.match(unknown.message.text, /could not be verified/);
    const high = results.find((x) => x.ruleId === "supabase.db.ssl-enforced");
    assert.equal(high.level, "error");
  });

  it("an all-pass run writes SARIF with no results", async () => {
    const written = {};
    await main(["--sarif", "x.sarif"], { env: ALL, fetchImpl: fakeFetch(PASS), writeFile: (f, d) => (written[f] = d) });
    assert.equal(JSON.parse(written["x.sarif"]).runs[0].results.length, 0);
  });

  it("parses provider names and flags", () => {
    assert.deepEqual(parseArgs([]).providers, ["supabase", "vercel", "cloudflare"]);
    assert.deepEqual(parseArgs(["vercel", "vercel", "--json"]), { providers: ["vercel"], json: true, sarif: null, strict: false, help: false });
  });
});
