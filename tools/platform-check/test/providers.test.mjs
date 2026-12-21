import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cloudflare, dmarcTags, txtValue } from "../lib/providers/cloudflare.mjs";
import { broadRedirects, supabase } from "../lib/providers/supabase.mjs";
import { isNextPublicSecret, looksSecret, vercel } from "../lib/providers/vercel.mjs";
import { runProvider, SEVERITIES } from "../lib/run.mjs";
import { byId, ENV, fakeFetch, loadFixture, PLANTED_SECRETS } from "./helpers.mjs";

const NOW = String(Date.parse("2026-12-22T00:00:00Z"));

const CASES = [
  {
    provider: supabase,
    env: { ...ENV.supabase, PLATFORM_CHECK_NOW: NOW },
    host: "api.supabase.com",
    calls: 7,
    // Every check fails on the fail fixture.
    failing: supabase.checks.map((c) => c.id),
  },
  {
    provider: vercel,
    env: ENV.vercel,
    host: "api.vercel.com",
    calls: 2,
    failing: vercel.checks.filter((c) => c.severity !== "note").map((c) => c.id),
  },
  {
    provider: cloudflare,
    env: ENV.cloudflare,
    host: "api.cloudflare.com",
    calls: 11,
    failing: cloudflare.checks.map((c) => c.id),
  },
];

for (const c of CASES) {
  const name = c.provider.name;
  describe(`${name} provider`, () => {
    it("every check has an id, a known severity, an expected value, a fix with a chapter and an API doc URL", () => {
      const ids = new Set();
      for (const check of c.provider.checks) {
        assert.match(check.id, new RegExp(`^${name}\\.[a-z0-9.-]+$`));
        assert.ok(!ids.has(check.id), `duplicate ${check.id}`);
        ids.add(check.id);
        assert.ok(SEVERITIES.includes(check.severity), check.id);
        assert.ok(check.title && check.expected && check.fix, check.id);
        assert.match(check.chapter, /^docs\/\d\d-[a-z0-9-]+\.md$/, check.id);
        assert.match(check.doc, /^https:\/\/(supabase\.com|vercel\.com|developers\.cloudflare\.com)\//, check.id);
        for (const k of check.needs) assert.ok(c.provider.sources.some((s) => s.key === k), `${check.id} needs unknown source ${k}`);
      }
    });

    it("passes every check on the recorded passing responses", async () => {
      const f = fakeFetch(loadFixture(`${name}-pass`));
      const results = await runProvider(c.provider, c.env, f);
      const notPass = results.filter((r) => r.status !== "pass");
      assert.deepEqual(notPass.map((r) => `${r.id}: ${r.actual}`), []);
      assert.equal(f.calls.length, c.calls);
    });

    it("fails the expected checks on the recorded failing responses", async () => {
      const results = await runProvider(c.provider, c.env, fakeFetch(loadFixture(`${name}-fail`)));
      const failing = results.filter((r) => r.status === "fail").map((r) => r.id).sort();
      assert.deepEqual(failing, [...c.failing].sort());
      assert.ok(results.every((r) => r.status !== "unknown"), "nothing unknown when every endpoint answered");
    });

    it("sends only GET requests, only to its own API host", async () => {
      for (const fx of ["pass", "fail"]) {
        const f = fakeFetch(loadFixture(`${name}-${fx}`));
        await runProvider(c.provider, c.env, f);
        assert.ok(f.calls.length > 0);
        for (const call of f.calls) {
          assert.equal(call.method, "GET", call.url);
          assert.equal(call.host, c.host, call.url);
          assert.equal(call.redirect, "error");
        }
      }
    });

    it("never copies secret fields from responses into results", async () => {
      for (const fx of ["pass", "fail"]) {
        const out = JSON.stringify(await runProvider(c.provider, c.env, fakeFetch(loadFixture(`${name}-${fx}`))));
        for (const s of PLANTED_SECRETS) assert.ok(!out.includes(s), `${s} leaked in ${fx}`);
      }
    });

    it("reports every check as unknown, never pass, when credentials are missing", async () => {
      const f = fakeFetch({});
      const results = await runProvider(c.provider, {}, f);
      assert.equal(results.length, c.provider.checks.length);
      assert.ok(results.every((r) => r.status === "unknown" && /skipped/.test(r.actual)));
      assert.equal(f.calls.length, 0, "no request without credentials");
    });

    it("reports checks as unknown when the token lacks permission (403)", async () => {
      const deny = () => new Response(JSON.stringify({ message: "missing permission" }), { status: 403 });
      const fixture = loadFixture(`${name}-pass`);
      const overrides = Object.fromEntries(Object.keys(fixture).map((k) => [k, deny]));
      const results = await runProvider(c.provider, c.env, fakeFetch(fixture, overrides));
      assert.ok(results.every((r) => r.status === "unknown"), JSON.stringify(results.filter((r) => r.status !== "unknown")));
      assert.ok(results.some((r) => /403/.test(r.actual)));
    });
  });
}

describe("missing fields and partial configuration", () => {
  it("a field missing from the response is unknown, not pass", async () => {
    const fx = loadFixture("supabase-pass");
    const auth = { ...fx["/v1/projects/abcdefghijklmnopqrst/config/auth"].body };
    delete auth.password_hibp_enabled;
    const overrides = { "/v1/projects/abcdefghijklmnopqrst/config/auth": { status: 200, body: auth } };
    const r = byId(await runProvider(supabase, ENV.supabase, fakeFetch(fx, overrides)));
    assert.equal(r["supabase.auth.leaked-password-protection"].status, "unknown");
    assert.match(r["supabase.auth.leaked-password-protection"].actual, /password_hibp_enabled/);
    assert.equal(r["supabase.auth.jwt-expiry"].status, "pass");
  });

  it("the experimental advisors endpoint disappearing makes only that check unknown", async () => {
    const fx = loadFixture("supabase-pass");
    delete fx["/v1/projects/abcdefghijklmnopqrst/advisors/security"];
    const r = byId(await runProvider(supabase, ENV.supabase, fakeFetch(fx)));
    assert.equal(r["supabase.advisors.no-security-errors"].status, "unknown");
    assert.equal(r["supabase.storage.no-public-buckets"].status, "pass");
  });

  it("network restrictions on a plan without them are unknown", async () => {
    const fx = loadFixture("supabase-pass");
    fx["/v1/projects/abcdefghijklmnopqrst/network-restrictions"].body = { entitlement: "disallowed", status: "applied", config: {} };
    const r = byId(await runProvider(supabase, ENV.supabase, fakeFetch(fx)));
    assert.equal(r["supabase.db.network-restrictions"].status, "unknown");
  });

  it("a recent completed backup passes without PITR, an old one fails", async () => {
    const fx = loadFixture("supabase-pass");
    const key = "/v1/projects/abcdefghijklmnopqrst/database/backups";
    fx[key].body = { pitr_enabled: false, walg_enabled: true, backups: [{ id: 1, is_physical_backup: false, status: "COMPLETED", inserted_at: "2026-12-21T03:00:00Z" }] };
    let r = byId(await runProvider(supabase, { ...ENV.supabase, PLATFORM_CHECK_NOW: NOW }, fakeFetch(fx)));
    assert.equal(r["supabase.db.recent-backup"].status, "pass");
    fx[key].body.backups[0].status = "FAILED";
    r = byId(await runProvider(supabase, { ...ENV.supabase, PLATFORM_CHECK_NOW: NOW }, fakeFetch(fx)));
    assert.equal(r["supabase.db.recent-backup"].status, "fail");
  });

  it("the workers.dev check is unknown when no Worker is named, and makes no request for it", async () => {
    const env = { ...ENV.cloudflare };
    delete env.CLOUDFLARE_ACCOUNT_ID;
    delete env.CLOUDFLARE_WORKER_NAME;
    const f = fakeFetch(loadFixture("cloudflare-pass"));
    const r = byId(await runProvider(cloudflare, env, f));
    assert.equal(r["cloudflare.workers-dev-off"].status, "unknown");
    assert.ok(!f.calls.some((c) => c.key.includes("/workers/")));
    assert.equal(r["cloudflare.ssl-strict"].status, "pass");
  });

  it("DNS checks are unknown when the zone lookup fails", async () => {
    const fx = loadFixture("cloudflare-pass");
    delete fx["/client/v4/zones/0123456789abcdef0123456789abcdef"];
    const r = byId(await runProvider(cloudflare, ENV.cloudflare, fakeFetch(fx)));
    for (const id of ["cloudflare.dmarc", "cloudflare.spf", "cloudflare.caa"]) assert.equal(r[id].status, "unknown", id);
  });

  it("Cloudflare success=false is unknown", async () => {
    const fx = loadFixture("cloudflare-pass");
    fx["/client/v4/zones/0123456789abcdef0123456789abcdef/settings/ssl"].body = { success: false, errors: [{ code: 1000, message: "x" }], messages: [], result: null };
    const r = byId(await runProvider(cloudflare, ENV.cloudflare, fakeFetch(fx)));
    assert.equal(r["cloudflare.ssl-strict"].status, "unknown");
  });

  it("uses the team id as a query parameter when set", async () => {
    const f = fakeFetch({});
    await runProvider(vercel, { ...ENV.vercel, VERCEL_TEAM_ID: "team_abc" }, f);
    assert.ok(f.calls.every((c) => c.key.endsWith("?teamId=team_abc")));
  });
});

describe("helpers", () => {
  it("flags wildcard hosts and plain http, allows exact origins, localhost and path globs", () => {
    assert.deepEqual(broadRedirects("https://app.example.com,https://app.example.com/,http://localhost:3000/**,http://127.0.0.1:54321"), []);
    assert.deepEqual(broadRedirects("https://*.vercel.app/**, http://staging.example.com ,https://app.example.com/**"), [
      "https://*.vercel.app/**",
      "http://staging.example.com",
    ]);
    assert.deepEqual(broadRedirects("com.example.app://callback"), []);
    assert.deepEqual(broadRedirects("**"), ["**"]);
    assert.deepEqual(broadRedirects(null), []);
  });

  it("joins quoted and split TXT strings and parses DMARC tags", () => {
    assert.equal(txtValue('"v=spf1 include:a " "-all"'), "v=spf1 include:a -all");
    assert.equal(txtValue("v=spf1 -all"), "v=spf1 -all");
    assert.deepEqual(dmarcTags("v=DMARC1; p=Reject; rua=mailto:a@b.c"), { v: "dmarc1", p: "reject", rua: "mailto:a@b.c" });
  });

  it("classifies variable names", () => {
    for (const k of ["STRIPE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "RESEND_API_KEY", "DATABASE_URL", "WEBHOOK_SECRET", "GITHUB_TOKEN"]) assert.ok(looksSecret(k), k);
    for (const k of ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_URL", "TURNSTILE_SITE_KEY", "STRIPE_PUBLISHABLE_KEY", "NODE_ENV"]) assert.ok(!looksSecret(k), k);
    // security-guard: allow next-public-secret -- a name the check must flag, not a real variable
    assert.ok(isNextPublicSecret("NEXT_PUBLIC_STRIPE_SECRET_KEY"));
    assert.ok(!isNextPublicSecret("NEXT_PUBLIC_SUPABASE_ANON_KEY"));
  });
});
