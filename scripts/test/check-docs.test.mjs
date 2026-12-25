import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkAgentsSections, checkDocs, checkLinks, checkReadme, checkSkillClaims, relativeLinks, stripCode } from "../check-docs.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A small repo that passes every check; `edit` changes files before the check runs. */
function fixture(edit = {}) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), "check-docs-"));
  dirs.push(dir);
  const files = {
    ".claude/skills/one/SKILL.md": "# one\nEnd with the Security report block from AGENTS.md section 5.\n",
    ".claude/skills/two/SKILL.md": "# two\n",
    "AGENTS.md": "# Agents\n\n## 1. Verify\n\n## 5. Method\n",
    "CLAUDE.md": "@AGENTS.md\n",
    "README.md": [
      "| 📖 **[2 chapters](#contents)** | |",
      "| 2 Claude Code skills | [`.claude/skills/`](.claude/skills) |",
      "Gates: 1 [invariants](security/invariants.json); 2 targeted security mutants.",
      "",
      "## Contents",
      "| 01 | [One](docs/01-one.md) |",
      "| 02 | [Two](docs/02-two.md) |",
      "",
    ].join("\n"),
    "docs/01-one.md": "# One\n\nSee [two](02-two.md#top) and [AGENTS.md](../AGENTS.md) section 1. Two skills.\n",
    "docs/02-two.md": "# Two\n\n```md\n[broken](nowhere.md) and 99 skills inside a code block are ignored\n```\n\n`[also](ignored.md)` [web](https://example.com) [anchor](#x)\n",
    "security/invariants.json": JSON.stringify({ invariants: [{ id: "SEC-001" }] }),
    "scripts/security-mutants.json": JSON.stringify({ mutants: [{ id: "a" }, { id: "b" }] }),
    ...edit,
  };
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  return dir;
}

describe("check-docs", () => {
  test("a consistent repo passes every check", () => {
    assert.deepEqual(checkDocs(fixture()), []);
  });

  test("(a) fails when a skill count in README, CLAUDE.md or docs differs from .claude/skills", () => {
    const dir = fixture({ ".claude/skills/three/SKILL.md": "# three\n" });
    const errors = checkSkillClaims(dir);
    assert.equal(errors.length, 2, errors.join("\n"));
    assert.match(errors.join("\n"), /README\.md:2: says "2 Claude Code skills" but \.claude\/skills has 3/);
    assert.match(errors.join("\n"), /docs\/01-one\.md:3: says "Two skills"/);
    // A folder without SKILL.md is not a skill.
    assert.deepEqual(checkSkillClaims(fixture({ ".claude/skills/notes/README.md": "x" })), []);
  });

  test("(b) fails when an AGENTS.md section reference has no matching heading", () => {
    const dir = fixture({ "docs/01-one.md": "# One\n\nFollow AGENTS.md section 7.\n" });
    assert.deepEqual(checkAgentsSections(dir), ['docs/01-one.md:3: refers to AGENTS.md section 7, but AGENTS.md has no "## 7." heading']);
    assert.deepEqual(checkAgentsSections(fixture()), []);
  });

  test("(c) and (d) fail when the chapter count is wrong or a chapter is missing from the contents", () => {
    const dir = fixture({ "docs/03-three.md": "# Three\n" });
    const errors = checkReadme(dir);
    assert.ok(errors.some((e) => /says "2 chapters" but docs\/ has 3/.test(e)), errors.join("\n"));
    assert.ok(errors.includes("README.md: chapter docs/03-three.md is not linked from the contents table"), errors.join("\n"));
  });

  test("(e) and (f) fail when the invariant or mutant count is stale", () => {
    const dir = fixture({
      "security/invariants.json": JSON.stringify({ invariants: [{ id: "SEC-001" }, { id: "SEC-002" }] }),
      "scripts/security-mutants.json": JSON.stringify({ mutants: [{ id: "a" }] }),
    });
    const errors = checkReadme(dir).join("\n");
    assert.match(errors, /says "1 invariants" but security\/invariants\.json has 2/);
    assert.match(errors, /says "2 targeted security mutants" but scripts\/security-mutants\.json has 1/);
  });

  test("(f) adds up every scripts/security-mutants*.json list", () => {
    const list = (...ids) => JSON.stringify({ mutants: ids.map((id) => ({ id })) });
    const dir = fixture({ "scripts/security-mutants.json": list("a", "b"), "scripts/security-mutants.vercel.json": list("c") });
    assert.match(checkReadme(dir).join("\n"), /says "2 targeted security mutants" but scripts\/security-mutants\*\.json have 3/);
  });

  test("(g) fails on a relative link that does not resolve, and ignores code, URLs and anchors", () => {
    const dir = fixture({ "docs/01-one.md": "# One\n\n[gone](missing.md) [ok](02-two.md) [up](../README.md#contents) ![img](img/x.png)\n" });
    assert.deepEqual(checkLinks(dir), [
      'docs/01-one.md:3: link target "missing.md" does not exist',
      'docs/01-one.md:3: link target "img/x.png" does not exist',
    ]);
    assert.deepEqual(
      relativeLinks("[a](b.md) [c](https://x.example) [d](#e) [f](mailto:a@b.example) `[g](h.md)`").map((l) => l.target),
      ["b.md"],
    );
    assert.equal(stripCode("x\n```\n[a](b.md)\n```\ny").split("\n").length, 5);
  });

  test("this repository passes", () => {
    assert.deepEqual(checkDocs(ROOT), []);
  });
});
