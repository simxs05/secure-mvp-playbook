// Every CLI script must still run when started through a symlinked path (macOS /tmp and /var/folders, a linked
// checkout, a hook that gets CLAUDE_PROJECT_DIR through a link). A main-guard that compares argv[1] without
// realpath imports the module, does nothing and exits 0: a gate that silently passes (adversarial case G10).
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TMP = mkdtempSync(join(realpathSync(tmpdir()), "main-guard-"));
const LINK = join(TMP, "repo-link");
symlinkSync(realpathSync(ROOT), LINK, "dir");
after(() => rmSync(TMP, { recursive: true, force: true }));

// [script, args]: args chosen so a real run always prints something and needs no network or build.
const SCRIPTS = [
  ["scripts/check-invariants.mjs", []],
  ["scripts/security-diff-guard.mjs", ["--list-rules"]],
  ["scripts/security-evidence.mjs", ["--no-such-flag"]],
  ["scripts/env-audit.mjs", ["--help"]],
  ["scripts/sbom.mjs", ["--no-such-flag"]],
  ["scripts/dep-policy.mjs", ["--no-such-flag"]],
  ["scripts/hygiene-issue.mjs", ["--no-such-flag"]],
  ["scripts/mutate-security.mjs", ["--list"]],
  ["tools/privacy-docs/generate.mjs", ["--check"]],
  ["examples/vercel/scripts/check-client-bundle.mjs", ["--no-such-dir"]],
  ["tools/audit/audit.mjs", ["--help"]],
  ["tests/adversarial/run.mjs", ["--md"]],
];

const run = (base, script, args) => {
  const r = spawnSync(process.execPath, [join(base, script), ...args], { cwd: base, encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "pipe"] });
  return { status: r.status, out: `${r.stdout}${r.stderr}`.trim() };
};

describe("CLI main-guards work through a symlinked path", () => {
  for (const [script, args] of SCRIPTS) {
    test(`${script} runs main() when started through a symlink`, () => {
      const direct = run(ROOT, script, args);
      const linked = run(LINK, script, args);
      assert.ok(direct.out.length > 0, `${script} printed nothing when run directly; pick other args for this test`);
      assert.ok(linked.out.length > 0, `${script} printed nothing through a symlink: its main-guard does not compare real paths`);
      assert.equal(linked.status, direct.status, `${script}: exit ${linked.status} through a symlink, ${direct.status} directly`);
    });
  }
});
