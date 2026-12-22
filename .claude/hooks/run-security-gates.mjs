#!/usr/bin/env node
// PreToolUse (on `git commit`) and Stop hook (sample, opt-in via .claude/settings.example.json).
// Runs the repo's security gates when they exist. If one fails, exit 2:
//  - on PreToolUse, the commit is blocked and Claude sees the gate output as the reason;
//  - on Stop, Claude is told to keep working and fix it.
// Assumes each gate exits non-zero on a blocking finding.
// The diff guard runs with --worktree: on PreToolUse the commit being made is still only staged (or, with
// `git add -A && git commit`, not even staged yet), and at Stop uncommitted work counts too.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  input = {};
}

// Avoid loops: if Claude is already continuing because of a Stop hook, let it stop.
if (input.hook_event_name === "Stop" && input.stop_hook_active === true) process.exit(0);

let root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
try {
  root = realpathSync(root); // a symlinked project folder must not change what the gates see
} catch {
  /* missing folder: existsSync below finds no gates */
}
const GATES = [
  ["scripts/security-diff-guard.mjs", "--worktree"],
  ["scripts/check-invariants.mjs"],
];
const gates = GATES.filter(([g]) => existsSync(join(root, g)));
if (gates.length === 0) process.exit(0);

const failures = [];
for (const [gate, ...args] of gates) {
  const r = spawnSync(process.execPath, [join(root, gate), ...args], { cwd: root, encoding: "utf8", timeout: 100_000 });
  if (r.status !== 0) {
    const out = `${r.stdout || ""}${r.stderr || ""}`.trim().split("\n").slice(-40).join("\n");
    failures.push(`$ node ${[gate, ...args].join(" ")}  (exit ${r.status ?? "timeout"})\n${out}`);
  }
}

if (failures.length) {
  process.stderr.write(
    `Security gates failed. Fix the cause; do not edit the gate, the tests or security/invariants.json.\n\n${failures.join("\n\n")}\n`,
  );
  process.exit(2);
}
process.exit(0);
