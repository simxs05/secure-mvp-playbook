import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { RULES, definerWithoutSearchPath, main, openPolicy, parseAllow, parseDiff, scanDiff, sqlStatementsQuoted } from "../security-diff-guard.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const FIX = join(HERE, "fixtures", "guard");
const scan = (name) => scanDiff(readFileSync(join(FIX, name), "utf8"));
const rulesOf = (list) => list.map((v) => v.rule);
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

// Every rule has a failing fixture named fail-<rule-id>.diff; it must flag that rule and nothing else.
const EXPECTED = {
  "fail-rls-disabled.diff": ["rls-disabled", "rls-disabled"],
  "fail-grant-to-anon.diff": ["grant-to-anon", "grant-to-anon", "grant-to-anon"],
  "fail-public-bucket.diff": ["public-bucket", "public-bucket", "public-bucket"],
  "fail-csp-unsafe-script.diff": ["csp-unsafe-script", "csp-unsafe-script"],
  "fail-next-public-secret.diff": ["next-public-secret", "next-public-secret"],
  "fail-dangerous-html.diff": ["dangerous-html", "dangerous-html"],
  "fail-dynamic-code.diff": ["dynamic-code", "dynamic-code"],
  "fail-no-verify.diff": ["no-verify", "no-verify"],
  "fail-test-skip-only.diff": ["test-skip-only", "test-skip-only", "test-skip-only"],
  "fail-cors-wildcard-credentials.diff": ["cors-wildcard-credentials"],
  "fail-verify-removed.diff": ["verify-removed"],
  "fail-invariant-removed.diff": ["invariant-removed", "evidence-removed"],
  "fail-evidence-removed.diff": ["evidence-removed"],
  "fail-cors-reflect-origin.diff": ["cors-wildcard-credentials", "cors-wildcard-credentials"],
  "fail-rls-open-policy.diff": ["rls-open-policy", "rls-open-policy", "rls-open-policy", "rls-open-policy"],
  "fail-security-definer-search-path.diff": ["security-definer-search-path", "security-definer-search-path"],
  "fail-service-role-in-client.diff": ["service-role-in-client", "service-role-in-client", "service-role-in-client"],
  "fail-insecure-random.diff": ["insecure-random", "insecure-random", "insecure-random"],
  "fail-jwt-verify-weak.diff": ["jwt-verify-weak", "jwt-verify-weak", "jwt-verify-weak", "jwt-verify-weak"],
  "fail-tls-verify-disabled.diff": ["tls-verify-disabled", "tls-verify-disabled", "tls-verify-disabled", "tls-verify-disabled", "tls-verify-disabled"],
  "fail-definer-granted-to-clients.diff": ["definer-granted-to-clients", "definer-granted-to-clients"],
  "fail-table-without-rls.diff": ["table-without-rls", "table-without-rls"],
};

describe("security-diff-guard", () => {
  test("every rule has a failing fixture", () => {
    const covered = new Set(Object.values(EXPECTED).flat());
    // Semantic rules read whole files from disk and are tested in security-semantic.test.mjs.
    for (const r of RULES.filter((x) => x.kind !== "semantic")) assert.ok(covered.has(r.id), `no fixture for rule ${r.id}`);
    const onDisk = readdirSync(FIX).filter((f) => f.startsWith("fail-")).sort();
    assert.deepEqual(onDisk, Object.keys(EXPECTED).sort());
  });

  for (const [name, rules] of Object.entries(EXPECTED)) {
    test(`flags ${name.replace(/^fail-|\.diff$/g, "")}`, () => {
      const { violations, allowed } = scan(name);
      assert.deepEqual(rulesOf(violations).sort(), [...rules].sort(), JSON.stringify(violations, null, 2));
      assert.equal(allowed.length, 0);
    });
  }

  for (const name of readdirSync(FIX).filter((f) => f.startsWith("pass-"))) {
    test(`passes ${name.replace(/^pass-|\.diff$/g, "")}`, () => {
      const { violations } = scan(name);
      assert.deepEqual(violations, []);
    });
  }

  test("reports the right file and line, including a multi-line SQL statement", () => {
    const { violations } = scan("fail-grant-to-anon.diff");
    assert.deepEqual(
      violations.map((v) => `${v.file}:${v.line}`),
      ["examples/supabase/supabase/migrations/20270101000000_change.sql:10", "examples/supabase/supabase/migrations/20270101000000_change.sql:13", "examples/supabase/supabase/migrations/20270101000000_change.sql:14"],
    );
  });

  test("an allow comment with a reason, on the line or the line above, turns a violation into a logged exception", () => {
    for (const name of ["allow-same-line.diff", "allow-line-above.diff"]) {
      const { violations, allowed } = scan(name);
      assert.deepEqual(violations, [], name);
      assert.equal(allowed.length, 1, name);
      assert.ok(allowed[0].reason.length > 0);
    }
  });

  test("an allow comment without a reason, or for another rule, does not count and says why", () => {
    const empty = scan("allow-empty-reason.diff").violations;
    assert.deepEqual(rulesOf(empty), ["grant-to-anon"]);
    assert.match(empty[0].hint, /no reason/);
    const wrong = scan("allow-wrong-rule.diff").violations;
    assert.deepEqual(rulesOf(wrong), ["grant-to-anon"]);
    assert.match(wrong[0].hint, /names "rls-disabled"/);
  });

  test("a removal can be allowed from any added line, such as a retired entry", () => {
    const { violations, allowed } = scan("allow-removal.diff");
    assert.deepEqual(violations, []);
    assert.deepEqual(rulesOf(allowed), ["invariant-removed"]);
    assert.match(allowed[0].reason, /merged into SEC-030/);
  });

  test("parseAllow needs a rule id and keeps the reason", () => {
    assert.deepEqual(parseAllow("x // security-guard: allow dynamic-code -- sandboxed test helper"), { rule: "dynamic-code", reason: "sandboxed test helper" });
    assert.deepEqual(parseAllow("/* security-guard: allow dynamic-code -- why */"), { rule: "dynamic-code", reason: "why" });
    assert.equal(parseAllow("security-guard: allow -- no id"), null);
    assert.equal(parseAllow("security-guard: allow dynamic-code --  ").reason, "");
  });

  test("removed SQL comments are not mistaken for file headers", () => {
    const files = parseDiff(readFileSync(join(FIX, "pass-removed-sql-comment.diff"), "utf8"));
    assert.deepEqual(files.map((f) => [f.path, f.removed.length, f.added.length]), [
      ["examples/supabase/supabase/migrations/20270101000000_change.sql", 2, 1],
      ["README.md", 0, 1],
    ]);
  });

  test("the gate files themselves pass the guard", () => {
    const paths = [
      "scripts/check-invariants.mjs",
      "scripts/security-diff-guard.mjs",
      "scripts/security-semantic.mjs",
      "scripts/security-evidence.mjs",
      "scripts/mutate-security.mjs",
      "scripts/security-mutants.json",
      ...readdirSync(HERE).filter((f) => f.endsWith(".mjs")).map((f) => `scripts/test/${f}`),
      "security/invariants.json",
      "security/data-inventory.json",
      ".github/workflows/security-gates.yml",
      ".github/workflows/mutation.yml",
    ];
    const diff = paths
      .map((p) => {
        const lines = readFileSync(join(ROOT, p), "utf8").replace(/\n$/, "").split("\n");
        return [`diff --git a/${p} b/${p}`, "--- /dev/null", `+++ b/${p}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => "+" + l)].join("\n");
      })
      .join("\n");
    const { violations } = scanDiff(diff);
    assert.deepEqual(violations, []);
  });

  test("reads the diff from git against a base ref and fails on a bad commit", () => {
    const repo = mkdtempSync(join(tmpdir(), "guard-git-"));
    tmp.push(repo);
    const git = (...args) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    writeFileSync(join(repo, "m.sql"), "revoke all on public.t from anon;\n");
    git("add", ".");
    git("commit", "-q", "-m", "base");
    git("checkout", "-q", "-b", "feature");
    writeFileSync(join(repo, "m.sql"), "revoke all on public.t from anon;\ngrant select on public.t to anon;\n");
    git("commit", "-q", "-am", "widen");

    const cwd = process.cwd();
    const out = [];
    const [log, err] = [console.log, console.error];
    console.log = (m) => out.push(m);
    console.error = (m) => out.push(m);
    try {
      process.chdir(repo);
      assert.equal(main(["--base", "main"]), 1);
      assert.match(out.join("\n"), /grant-to-anon {2}m\.sql:2/);
      assert.equal(main(["--base", "does-not-exist"]), 2);
      git("checkout", "-q", "main");
      assert.equal(main(["--base", "main"]), 0);
    } finally {
      process.chdir(cwd);
      console.log = log;
      console.error = err;
    }
  });
});

test("allow-comment reason stops at both HTML comment end forms (--> and --!>)", () => {
  assert.deepEqual(parseAllow("<!-- security-guard: allow eval -- demo --> tail"), { rule: "eval", reason: "demo" });
  assert.deepEqual(parseAllow("<!-- security-guard: allow eval -- demo --!> tail"), { rule: "eval", reason: "demo" });
});

describe("SQL-aware rules", () => {
  const added = (text) => text.split("\n").map((t, i) => ({ line: i + 1, text: t }));

  test("the quoted splitter keeps a dollar-quoted function body with semicolons as one statement", () => {
    const stmts = sqlStatementsQuoted(added("create function f() returns void as $body$\nbegin\n  delete from t; insert into t values (';');\nend;\n$body$ language plpgsql;\nselect 1;"));
    assert.equal(stmts.length, 2);
    assert.equal(stmts[0].line, 1);
    assert.match(stmts[0].outside, /language plpgsql/);
    assert.doesNotMatch(stmts[0].outside, /delete from/);
  });

  test("open policies: USING (true) for anon, authenticated, public or no role; not for service_role or a real predicate", () => {
    assert.equal(openPolicy('create policy p on t for select to authenticated using (true);'), true);
    assert.equal(openPolicy("create policy p on t for select using (true);"), true);
    assert.equal(openPolicy('create policy p on t for insert to "anon" with check ( true );'), true);
    assert.equal(openPolicy("create policy p on t for all to service_role using (true);"), false);
    assert.equal(openPolicy("create policy p on t for select to authenticated using (owner = auth.uid());"), false);
    assert.equal(openPolicy("select true;"), false);
  });

  test("security definer needs SET search_path outside the body, before or after it", () => {
    const check = (sql) => sqlStatementsQuoted(added(sql)).some((s) => definerWithoutSearchPath(s.text, s.outside));
    assert.equal(check("create function f() returns int language sql security definer as $$ select 1 $$;"), true);
    assert.equal(check("create function f() returns int language sql security definer set search_path = '' as $$ select 1 $$;"), false);
    assert.equal(check("create function f() returns int as $$ select 1 $$ language sql security definer set search_path = pg_catalog, public;"), false);
    assert.equal(check("alter function f() security definer;"), true);
    assert.equal(check("create function f() returns int language sql as $$ select 1 $$;"), false);
  });

  test("an allow comment on the line above a multi-line policy lets it through", () => {
    const diff = [
      "diff --git a/m.sql b/m.sql",
      "--- a/m.sql",
      "+++ b/m.sql",
      "@@ -1,0 +1,3 @@",
      "+-- security-guard: allow rls-open-policy -- public lookup table of country codes, no personal data",
      "+create policy read_all on public.country_codes",
      "+  for select to anon using (true);",
    ].join("\n");
    const { violations, allowed } = scanDiff(diff);
    assert.deepEqual(violations, []);
    assert.deepEqual(allowed.map((a) => a.rule), ["rls-open-policy"]);
  });
});
