import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { RULES, audit, jwtRole, main, redact, sqlStatements, toMarkdown, toSarif } from "../audit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const FIX = join(HERE, "fixtures");
const CLI = join(HERE, "..", "audit.mjs");
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

const summary = (r) => r.findings.map((f) => `${f.severity} ${f.id} ${f.file}:${f.line}`);
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

// The exact findings each fixture must produce, in report order (severity, rule id, file, line).
const INSECURE_NEXT = [
  "critical rls-missing supabase/migrations/20260101000000_init.sql:8",
  "critical service-role-in-client components/AdminPanel.tsx:5",
  "high cors-wildcard-credentials app/api/chat/route.ts:11",
  "high env-file-committed .env:4",
  "high grant-to-anon supabase/migrations/20260101000000_init.sql:22",
  "high policy-always-true supabase/migrations/20260101000000_init.sql:20",
  "high public-env-secret .env:4",
  "high webhook-unverified app/api/webhooks/stripe/route.ts:2",
  "medium analytics-without-consent app/layout.tsx:6",
  "medium cookie-flags app/api/login/route.ts:7",
  "medium dangerous-html components/AdminPanel.tsx:9",
  "medium definer-no-search-path supabase/migrations/20260101000000_init.sql:24",
  "medium gitignore-env-missing .gitignore:0",
  "medium google-fonts app/layout.tsx:5",
  "medium headers-missing next.config.js:1",
  "medium llm-no-max-tokens app/api/chat/route.ts:8",
  "medium llm-no-spend-cap app/api/chat/route.ts:0",
  "medium no-ci-security .github/workflows (missing):0",
  "medium no-lockfile package.json:1",
  "medium rls-not-forced supabase/migrations/20260101000000_init.sql:2",
  "medium route-no-auth app/api/chat/route.ts:6",
  "medium route-no-auth app/api/notes/route.ts:6",
  "medium secret-literal .env:4",
  "medium secret-literal lib/stripe.ts:4",
  "medium third-party-script app/layout.tsx:6",
  "medium third-party-script app/layout.tsx:7",
  "medium upload-unchecked app/api/upload/route.ts:9",
  "low no-security-md SECURITY.md (missing):0",
];

const INSECURE_WORKER = [
  "high cors-wildcard-credentials src/index.ts:9",
  "high sql-string-interpolation src/index.ts:31",
  "high webhook-unverified src/index.ts:19",
  "high wrangler-plain-secret wrangler.toml:8",
  "medium auth-no-rate-limit src/index.ts:17",
  "medium cookie-flags src/index.ts:35",
  "medium dynamic-code src/index.ts:49",
  "medium gitignore-env-missing .gitignore:1",
  "medium headers-missing wrangler.toml:1",
  "medium llm-no-max-tokens src/index.ts:50",
  "medium llm-no-spend-cap src/index.ts:0",
  "medium no-ci-security .github/workflows (missing):0",
  "low no-security-md SECURITY.md (missing):0",
];

describe("audit fixtures", () => {
  test("insecure Next.js + Supabase app: exact findings", () => {
    const r = audit(join(FIX, "insecure-next-supabase"));
    assert.deepEqual(r.stack, ["Next.js", "Supabase"]);
    assert.deepEqual(summary(r), INSECURE_NEXT);
  });

  test("insecure Cloudflare Worker app: exact findings", () => {
    const r = audit(join(FIX, "insecure-worker"));
    assert.deepEqual(r.stack, ["Cloudflare Workers"]);
    assert.deepEqual(summary(r), INSECURE_WORKER);
  });

  test("D1 migrations are not asked for row level security", () => {
    const r = audit(join(FIX, "insecure-worker"));
    assert.ok(!r.findings.some((f) => f.id.startsWith("rls-")));
  });

  test("hardened app: zero findings, and in particular zero high or critical", () => {
    const r = audit(join(FIX, "hardened"));
    assert.deepEqual(r.stack, ["Next.js", "Supabase"]);
    assert.equal(r.findings.filter((f) => f.severity === "critical" || f.severity === "high").length, 0);
    assert.deepEqual(summary(r), []);
  });

  test("every rule in the catalogue is exercised by an insecure fixture", () => {
    const hit = new Set([...INSECURE_NEXT, ...INSECURE_WORKER].map((s) => s.split(" ")[1]));
    for (const id of Object.keys(RULES).filter((x) => x !== "csp-unsafe-script")) assert.ok(hit.has(id), `no fixture produces ${id}`); // csp-unsafe-script: own test below
  });

  test("csp-unsafe-script is flagged", () => {
    const d = mkdtempSync(join(tmpdir(), "audit-csp-"));
    tmp.push(d);
    writeFileSync(join(d, "_headers"), "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'\n  X-Content-Type-Options: nosniff\n");
    writeFileSync(join(d, "index.html"), "<!doctype html><title>x</title>");
    const r = audit(d, { noGit: true });
    assert.deepEqual(summary(r), ["medium csp-unsafe-script _headers:2"]);
  });

  test("every finding links to a playbook chapter, and examples exist in this repo", () => {
    for (const [id, rule] of Object.entries(RULES)) {
      assert.ok(rule.docs.length > 0, id);
      for (const d of rule.docs) assert.ok(readFileSync(join(ROOT, d.split("#")[0]), "utf8").length > 0, `${id}: ${d}`);
      if (rule.example) assert.ok(readFileSync(join(ROOT, rule.example), "utf8").length > 0, `${id}: ${rule.example}`);
    }
  });
});

describe("Supabase migrations are replayed in order", () => {
  test("a later migration that fixes RLS, policies, grants and definers clears those findings", () => {
    const d = mkdtempSync(join(tmpdir(), "audit-replay-"));
    tmp.push(d);
    cpSync(join(FIX, "insecure-next-supabase"), d, { recursive: true });
    const db = (r) => summary(r).filter((s) => /rls-|policy-|grant-|definer-/.test(s));
    assert.equal(db(audit(d, { noGit: true })).length, 5);
    writeFileSync(
      join(d, "supabase", "migrations", "20260102000000_fix.sql"),
      [
        "alter table public.notes enable row level security;",
        "alter table public.notes force row level security;",
        "alter table public.profiles force row level security;",
        "drop policy messages_read on public.messages;",
        "revoke all on public.notes, public.profiles, public.messages from anon, public;",
        "create or replace function public.make_admin(target uuid) returns void",
        "language sql security definer set search_path = ''",
        "as $$ update public.profiles set display_name = 'admin' where id = target; $$;",
      ].join("\n"),
    );
    assert.deepEqual(db(audit(d, { noGit: true })), []);
  });

  test("the SQL splitter keeps function bodies, quotes and comments intact", () => {
    const st = sqlStatements("-- a; comment\ncreate function f() returns int as $body$ select 1; select 2; $body$ language sql;\nselect 'x;y';");
    assert.equal(st.length, 2);
    assert.match(st[0].text, /^create function f\(\)[\s\S]*\$body\$ language sql$/);
    assert.equal(st[1].text, "select 'x;y'");
  });
});

describe("audit on this repository's examples", () => {
  // The examples are the reference implementations: they must be clean. --inherit reads the root
  // .gitignore, CI workflows and SECURITY.md, which live at the repository root, not in each example.
  for (const ex of ["vercel", "worker", "supabase", "privacy-audit"]) {
    test(`examples/${ex} has no findings`, () => {
      const r = audit(join(ROOT, "examples", ex), { inherit: true });
      assert.deepEqual(summary(r), []);
    });
  }
  test("the one suppression in the examples carries a reason", () => {
    const r = audit(join(ROOT, "examples", "worker"), { inherit: true });
    assert.deepEqual(r.suppressed.map((s) => `${s.id} ${s.file}`), ["sql-string-interpolation scripts/restore-drill.check.ts"]);
    assert.ok(r.suppressed[0].reason.length > 10);
  });
});

describe("secrets never leak into reports", () => {
  test("redaction hides fake secret values in every output format", () => {
    const r = audit(join(FIX, "insecure-next-supabase"));
    const outputs = [toMarkdown(r), JSON.stringify(r.findings), toSarif(r)];
    for (const out of outputs) {
      assert.ok(!out.includes("sk_test_FAKE_not_a_real_key_0000"), "Stripe-style fake key leaked");
      assert.ok(!out.includes("sk_test_FAKE_not_a_real_key_1111"), "Stripe-style fake key leaked");
      assert.ok(!out.includes("FAKE-service-role-not-a-real-key"), "service-role value leaked");
    }
    const w = audit(join(FIX, "insecure-worker"));
    assert.ok(!toMarkdown(w).includes("FAKE-not-a-real-secret-0000"));
  });

  test("redact keeps env references and hides values", () => {
    assert.equal(redact("apiKey: process.env.OPENAI_API_KEY"), "apiKey: process.env.OPENAI_API_KEY");
    assert.match(redact('WEBHOOK_SECRET = "aaaaaaaaaaaa"'), /WEBHOOK_SECRET = "aaa\.\.\.\[redacted\]"/);
  });

  test("a service_role JWT is recognised (built at runtime, never stored in the repo)", () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role: "service_role", iss: "fixture" })}.FAKEsignatureFAKE`;
    assert.equal(jwtRole(jwt), "service_role");
    const d = mkdtempSync(join(tmpdir(), "audit-jwt-"));
    tmp.push(d);
    writeFileSync(join(d, "client.ts"), `export const key = "${jwt}";\n`);
    const r = audit(d, { noGit: true });
    const f = r.findings.find((x) => x.id === "secret-literal");
    assert.equal(f?.severity, "critical");
    assert.ok(!toMarkdown(r).includes(jwt));
  });

  test("an env file outside git is flagged unless .gitignore covers it", () => {
    const d = mkdtempSync(join(tmpdir(), "audit-env-"));
    tmp.push(d);
    cpSync(join(FIX, "hardened"), d, { recursive: true });
    writeFileSync(join(d, ".env"), "OPENAI_API_KEY=FAKE-value-not-real-123\n");
    assert.deepEqual(summary(audit(d, { noGit: true })), []);
    writeFileSync(join(d, ".gitignore"), "node_modules/\n");
    assert.deepEqual(summary(audit(d, { noGit: true })), ["high env-file-committed .env:1", "medium gitignore-env-missing .gitignore:1"]);
  });
});

describe("CLI", () => {
  test("exits 1 on a high finding, 0 on the hardened fixture", () => {
    assert.equal(run([join(FIX, "insecure-worker")]).status, 1);
    assert.equal(run([join(FIX, "hardened")]).status, 0);
  });

  test("--fail-on changes the threshold", () => {
    assert.equal(run([join(FIX, "insecure-worker"), "--fail-on", "critical"]).status, 0);
    assert.equal(run([join(FIX, "insecure-next-supabase"), "--fail-on", "critical"]).status, 1);
    assert.equal(run([join(FIX, "insecure-worker"), "--fail-on", "none"]).status, 0);
    assert.equal(run([join(FIX, "insecure-worker"), "--fail-on", "bogus"]).status, 2);
  });

  test("--json is valid and counts match", () => {
    const r = run([join(FIX, "insecure-worker"), "--json"]);
    const j = JSON.parse(r.stdout);
    assert.deepEqual(j.counts, { critical: 0, high: 4, medium: 8, low: 1 });
    for (const f of j.findings) for (const k of ["id", "severity", "file", "line", "why", "fix", "docs"]) assert.ok(k in f, k);
  });

  test("--sarif is SARIF 2.1.0 with one result per finding", () => {
    const s = JSON.parse(run([join(FIX, "insecure-next-supabase"), "--sarif"]).stdout);
    assert.equal(s.version, "2.1.0");
    assert.equal(s.runs[0].results.length, INSECURE_NEXT.length);
    const ids = s.runs[0].tool.driver.rules.map((r) => r.id);
    for (const res of s.runs[0].results) assert.equal(ids[res.ruleIndex], res.ruleId);
    assert.ok(s.runs[0].results.every((x) => ["error", "warning", "note"].includes(x.level)));
  });

  test("markdown report lists fix order, links and what was not checked", () => {
    const out = run([join(FIX, "insecure-worker")]).stdout;
    assert.match(out, /^# Security audit: insecure-worker/m);
    assert.match(out, /## Fix in this order/);
    assert.ok(out.includes("https://github.com/simxs05/secure-mvp-playbook/blob/main/docs/08-webhooks.md"));
    assert.match(out, /## Not checked by this tool/);
  });

  test("usage errors exit 2", () => {
    assert.equal(run([]).status, 2);
    assert.equal(run(["/definitely/not/a/dir"]).status, 2);
    assert.equal(run(["--nope"]).status, 2);
    assert.equal(main(["--list-rules"], { log: () => {}, err: () => {} }), 0);
  });

  test("the tool has no network code", () => {
    const src = readFileSync(CLI, "utf8");
    assert.doesNotMatch(src, /from\s+["']node:(?:http|https|net|dns|tls|dgram)["']/);
    assert.doesNotMatch(src, /\bfetch\s*\(\s*[`"'h]/);
    assert.doesNotMatch(src, /WebSocket|XMLHttpRequest/);
  });
});

describe("regex performance", () => {
  test("SQL interpolation check finishes fast on a long adversarial helper call", () => {
    const dir = mkdtempSync(join(tmpdir(), "audit-redos-"));
    try {
      writeFileSync(join(dir, "package.json"), "{}");
      const evil = `db.prepare(\`SELECT \${f(${"'a' ".repeat(5000)}x)}\`);\ndb.prepare(\`SELECT \${f('a', 'b')}\`);\n`;
      writeFileSync(join(dir, "index.js"), evil);
      const t0 = Date.now();
      audit(dir);
      assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
