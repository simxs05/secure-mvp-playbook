import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { asvsIdsFrom, checkInvariants, extractTests, main } from "../check-invariants.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A throwaway repo with one TS suite, one SQL suite and an ASVS table. */
function fixtureRepo() {
  const root = mkdtempSync(join(tmpdir(), "inv-"));
  tmp.push(root);
  const files = {
    "ex/web/test/a.test.ts": `describe("x", () => {\n  it("rejects a wrong token", () => {});\n  test('handles "quotes" and it\\'s fine', () => {});\n});\n`,
    "ex/db/tests/t.test.sql": `select ok(true, 'anon cannot read documents');\n-- select ok(true, 'commented out');\nselect is(1, 1, 'it''s quoted');\n`,
    "docs/asvs-mapping.md": "| ID | Level |\n| --- | --- |\n| 3.5.1 | L1 |\n| 8.2.2 | L1 |\n",
  };
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), c);
  }
  return root;
}

const baseDoc = () => ({
  suites: { web: { runner: "vitest", dir: "ex/web" }, db: { runner: "pgtap", dir: "ex/db" } },
  invariants: [
    {
      id: "SEC-001",
      title: "CSRF",
      rationale: "Because.",
      severity: "high",
      asvs: ["3.5.1"],
      evidence: [{ suite: "web", file: "ex/web/test/a.test.ts", test: "rejects a wrong token" }],
    },
    {
      id: "SEC-002",
      title: "RLS",
      rationale: "Because.",
      severity: "critical",
      asvs: ["8.2.2"],
      evidence: [{ suite: "db", file: "ex/db/tests/t.test.sql", test: "anon cannot read documents" }],
    },
  ],
});

const run = (root, doc) => checkInvariants({ root, doc, asvsIds: asvsIdsFrom(readFileSync(join(root, "docs/asvs-mapping.md"), "utf8")) });

describe("check-invariants", () => {
  test("the repo's own security/invariants.json passes", () => {
    const doc = JSON.parse(readFileSync(join(ROOT, "security/invariants.json"), "utf8"));
    const { errors, stats } = run(ROOT, doc);
    assert.deepEqual(errors, []);
    assert.ok(stats.invariants >= 20 && stats.invariants <= 60, `expected 20 to 60 invariants, got ${stats.invariants}`);
  });

  test("a valid fixture passes and counts its evidence", () => {
    const { errors, stats } = run(fixtureRepo(), baseDoc());
    assert.deepEqual(errors, []);
    assert.equal(stats.evidence, 2);
  });

  test("reports a missing file, a renamed test, an unknown ASVS id and a file outside its suite", () => {
    const root = fixtureRepo();
    const doc = baseDoc();
    doc.invariants[0].evidence.push({ suite: "web", file: "ex/web/test/gone.test.ts", test: "x" });
    doc.invariants[0].evidence.push({ suite: "web", file: "ex/web/test/a.test.ts", test: "rejects a wrong token!" });
    doc.invariants[0].evidence.push({ suite: "web", file: "ex/db/tests/t.test.sql", test: "anon cannot read documents" });
    doc.invariants[1].asvs.push("99.9.9");
    const { errors } = run(root, doc);
    assert.equal(errors.length, 4, errors.join("\n"));
    assert.ok(errors.some((e) => e.includes("file not found: ex/web/test/gone.test.ts")));
    assert.ok(errors.some((e) => e.includes('no test titled "rejects a wrong token!"')));
    assert.ok(errors.some((e) => e.includes("ASVS 99.9.9 is not listed")));
    assert.ok(errors.some((e) => e.includes('outside suite "web"')));
  });

  test("rejects duplicate ids, a bad severity, missing fields, unknown suites and reused retired ids", () => {
    const doc = baseDoc();
    doc.invariants[1].id = "SEC-001";
    doc.invariants[1].severity = "urgent";
    doc.invariants[1].rationale = " ";
    doc.invariants[0].evidence[0].suite = "nope";
    doc.invariants.push({ ...baseDoc().invariants[1], id: "SEC-003" });
    doc.retired = [{ id: "SEC-003", reason: "merged" }];
    const { errors } = run(fixtureRepo(), doc);
    for (const want of ["duplicate id", "severity must be one of", '"rationale" is required', 'unknown suite "nope"', "listed as retired"])
      assert.ok(errors.some((e) => e.includes(want)), `missing error: ${want}\n${errors.join("\n")}`);
  });

  test("refuses evidence that points at a skipped or todo test", () => {
    const root = fixtureRepo();
    const modifier = ["it", "skip"].join(".");
    writeFileSync(join(root, "ex/web/test/b.test.ts"), `${modifier}("never runs", () => {});\n`);
    const doc = baseDoc();
    doc.invariants[0].evidence = [{ suite: "web", file: "ex/web/test/b.test.ts", test: "never runs" }];
    const { errors } = run(root, doc);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /marked \.skip and never runs/);
  });

  test("rejects paths that leave the repo", () => {
    const doc = baseDoc();
    doc.invariants[0].evidence[0].file = "../outside.test.ts";
    assert.match(run(fixtureRepo(), doc).errors.join("\n"), /repo-relative path/);
  });

  test("extracts TS titles with escapes and SQL descriptions, ignoring SQL comments", () => {
    const ts = extractTests(readFileSync(join(fixtureRepo(), "ex/web/test/a.test.ts"), "utf8"), "a.test.ts").map((t) => t.title);
    assert.deepEqual(ts, ["rejects a wrong token", `handles "quotes" and it's fine`]);
    const sql = extractTests("select ok(true, 'a');\n-- select ok(true, 'b');\nselect is(1, 1, 'it''s');", "t.sql").map((t) => t.title);
    assert.deepEqual(sql, ["a", "it's"]);
  });

  test("the CLI exits 0 on the repo and 1 with a list of problems", () => {
    const root = fixtureRepo();
    const doc = baseDoc();
    doc.invariants[0].evidence[0].test = "renamed";
    mkdirSync(join(root, "security"));
    writeFileSync(join(root, "security/invariants.json"), JSON.stringify(doc));
    const errs = [];
    const orig = console.error;
    console.error = (m) => errs.push(m);
    try {
      assert.equal(main(["--root", root]), 1);
    } finally {
      console.error = orig;
    }
    assert.match(errs.join("\n"), /no test titled "renamed"/);
    const log = console.log;
    console.log = () => {};
    try {
      assert.equal(main(["--root", ROOT]), 0);
    } finally {
      console.log = log;
    }
  });
});
