import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { LIMITS, evaluate, main, parseTap, parseVitestJson, toMarkdown } from "../security-evidence.mjs";

const ROOT = "/repo";
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

const doc = {
  suites: { w: { dir: "ex/w" }, db: { dir: "ex/db" }, pa: { dir: "ex/pa" } },
  invariants: [
    { id: "SEC-001", title: "All pass", severity: "high", asvs: ["1.1.1"], evidence: [{ suite: "w", file: "ex/w/test/a.test.ts", test: "one" }, { suite: "w", file: "ex/w/test/a.test.ts", test: "two" }] },
    { id: "SEC-002", title: "One fails", severity: "high", asvs: ["1.1.1"], evidence: [{ suite: "w", file: "ex/w/test/a.test.ts", test: "one" }, { suite: "w", file: "ex/w/test/a.test.ts", test: "broken" }] },
    { id: "SEC-003", title: "Never ran", severity: "critical", asvs: ["1.1.1"], evidence: [{ suite: "db", file: "ex/db/tests/t.sql", test: "rls on" }] },
    { id: "SEC-004", title: "Partly ran", severity: "medium", asvs: ["1.1.1"], evidence: [{ suite: "w", file: "ex/w/test/a.test.ts", test: "one" }, { suite: "db", file: "ex/db/tests/t.sql", test: "rls on" }] },
    { id: "SEC-005", title: "Skipped", severity: "low", asvs: ["1.1.1"], evidence: [{ suite: "w", file: "ex/w/test/a.test.ts", test: "later" }] },
    { id: "SEC-006", title: "Same title, other file", severity: "low", asvs: ["1.1.1"], evidence: [{ suite: "w", file: "ex/w/test/b.test.ts", test: "one" }] },
    { id: "SEC-007", title: "From TAP", severity: "low", asvs: ["1.1.1"], evidence: [{ suite: "pa", file: "ex/pa/test/x.test.mjs", test: "finds # hosts" }] },
  ],
};

const vitest = {
  testResults: [
    {
      name: "/repo/ex/w/test/a.test.ts",
      status: "failed",
      assertionResults: [
        { title: "one", status: "passed" },
        { title: "two", status: "passed" },
        { title: "broken", status: "failed" },
        { title: "later", status: "skipped" },
      ],
    },
  ],
};

const tap = "TAP version 13\n# Subtest: finds \\# hosts\nok 1 - finds \\# hosts\n  ---\n  duration_ms: 3\n  ...\nok 2 - pending thing # SKIP not yet\nnot ok 3 - bad one\n1..3\n";

describe("security-evidence", () => {
  test("an invariant passes only when every evidence test ran and passed", () => {
    const r = evaluate(doc, { w: { kind: "vitest", map: parseVitestJson(vitest, ROOT) }, pa: { kind: "tap", map: parseTap(tap) } });
    const status = Object.fromEntries(r.invariants.map((i) => [i.id, i.status]));
    assert.deepEqual(status, { "SEC-001": "pass", "SEC-002": "fail", "SEC-003": "unknown", "SEC-004": "unknown", "SEC-005": "unknown", "SEC-006": "unknown", "SEC-007": "pass" });
    assert.deepEqual(r.summary, { total: 7, pass: 2, fail: 1, unknown: 4 });
  });

  test("with no results at all, nothing passes", () => {
    const r = evaluate(doc, {});
    assert.equal(r.summary.pass, 0);
    assert.equal(r.summary.unknown, 7);
    assert.ok(r.invariants.every((i) => i.evidence.every((e) => e.status === "not-run")));
  });

  test("a test file that failed to load counts as failed, not missing", () => {
    const crashed = { testResults: [{ name: "/repo/ex/w/test/b.test.ts", status: "failed", assertionResults: [] }] };
    const r = evaluate(doc, { w: { kind: "vitest", map: parseVitestJson(crashed, ROOT) } });
    assert.equal(r.invariants.find((i) => i.id === "SEC-006").status, "fail");
  });

  test("parses TAP passes, failures, SKIP directives and escaped titles", () => {
    const m = parseTap(tap);
    assert.deepEqual(m.get("finds # hosts"), ["passed"]);
    assert.deepEqual(m.get("pending thing"), ["skipped"]);
    assert.deepEqual(m.get("bad one"), ["failed"]);
  });

  test("the markdown names the commit, every invariant and the limits", () => {
    const r = { commit: "abc123", date: "2026-01-01T00:00:00.000Z", suitesRun: ["w"], ...evaluate(doc, { w: { kind: "vitest", map: parseVitestJson(vitest, ROOT) } }), limits: LIMITS };
    const md = toMarkdown(r);
    assert.match(md, /Commit `abc123`/);
    for (const inv of doc.invariants) assert.ok(md.includes(inv.id));
    assert.match(md, /## Failed evidence\n\n- SEC-002: ex\/w\/test\/a\.test\.ts: "broken"/);
    assert.match(md, /## Limits/);
  });

  test("the CLI writes JSON and markdown and fails when a required suite did not run", () => {
    const dir = mkdtempSync(join(tmpdir(), "evidence-"));
    tmp.push(dir);
    const inv = join(dir, "inv.json");
    const okDoc = { suites: doc.suites, invariants: [doc.invariants[0], doc.invariants[2]] };
    writeFileSync(inv, JSON.stringify(okDoc));
    writeFileSync(join(dir, "w.json"), JSON.stringify({ testResults: [{ ...vitest.testResults[0], name: join(dir, "ex/w/test/a.test.ts") }] }));
    const out = join(dir, "e.json");
    const md = join(dir, "e.md");
    const quiet = [console.log, console.error];
    console.log = console.error = () => {};
    try {
      const args = ["--root", dir, "--invariants", inv, "--vitest", `w=${join(dir, "w.json")}`, "--out", out, "--md", md, "--sha", "deadbeef", "--fail-on-fail"];
      assert.equal(main(args), 0, "unknown is not a failure unless the suite is required");
      const report = JSON.parse(readFileSync(out, "utf8"));
      assert.equal(report.commit, "deadbeef");
      assert.ok(report.date);
      assert.deepEqual(report.summary, { total: 2, pass: 1, fail: 0, unknown: 1 });
      assert.ok(report.limits.length > 0);
      assert.match(readFileSync(md, "utf8"), /1 pass, 0 fail, 1 unknown/);
      assert.equal(main([...args, "--require", "w,db"]), 1);
      assert.equal(main([...args.slice(0, 4), "--vitest", `w=${join(dir, "missing.json")}`, "--out", out, "--md", md, "--require", "w", "--fail-on-fail"]), 1);
    } finally {
      [console.log, console.error] = quiet;
    }
  });
});

test("markdown escapes backslashes before pipes in titles, so a title cannot break the table", () => {
  const report = { commit: "abc", date: "2026-01-01T00:00:00.000Z", suitesRun: [], ...evaluate({ suites: { w: { dir: "ex/w" } }, invariants: [{ id: "SEC-900", title: "a\\|b", severity: "low", asvs: [], evidence: [] }] }, {}), limits: LIMITS };
  const row = toMarkdown(report).split("\n").find((l) => l.startsWith("| SEC-900"));
  assert.ok(row.includes("a\\\\\\|b"), row);
  assert.equal(row.split(/(?<!\\)\|/).length, 7, row);
});

test("pgTAP output captured with psql turns database invariants into pass or fail; a missing TAP file keeps them unknown", () => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-pgtap-"));
  tmp.push(dir);
  const inv = join(dir, "inv.json");
  writeFileSync(inv, JSON.stringify({ suites: doc.suites, invariants: [doc.invariants[2], { id: "SEC-008", title: "DB fails", severity: "high", asvs: [], evidence: [{ suite: "db", file: "ex/db/tests/t.sql", test: "tenant A cannot read tenant B" }] }] }));
  // What `psql -X -q -t -A -f security.test.sql` prints for a pgTAP file: plan, ok lines, diagnostics.
  const tap = ["1..2", "ok 1 - rls on", "not ok 2 - tenant A cannot read tenant B", "# Failed test 2: \"tenant A cannot read tenant B\"", "#          got: 1", "#     expected: 0", "# Looks like you failed 1 test of 2", ""].join("\n");
  writeFileSync(join(dir, "db.tap"), tap);
  const out = join(dir, "e.json");
  const md = join(dir, "e.md");
  const quiet = [console.log, console.error];
  console.log = console.error = () => {};
  try {
    const base = ["--root", dir, "--invariants", inv, "--out", out, "--md", md, "--sha", "x"];
    assert.equal(main([...base, "--tap", `db=${join(dir, "db.tap")}`, "--fail-on-fail"]), 1, "a failing pgTAP assertion fails the report");
    let report = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(Object.fromEntries(report.invariants.map((i) => [i.id, i.status])), { "SEC-003": "pass", "SEC-008": "fail" });
    // The pgtap job did not run or its artifact is missing: never pass, only unknown.
    assert.equal(main([...base, "--tap", `db=${join(dir, "missing.tap")}`, "--fail-on-fail"]), 0);
    report = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(Object.fromEntries(report.invariants.map((i) => [i.id, i.status])), { "SEC-003": "unknown", "SEC-008": "unknown" });
    assert.ok(report.inputProblems.some((p) => p.includes("missing.tap")));
  } finally {
    [console.log, console.error] = quiet;
  }
});
