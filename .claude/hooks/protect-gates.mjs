#!/usr/bin/env node
// PreToolUse hook (sample, opt-in via .claude/settings.example.json).
// Blocks the agent from editing the files that define the security gates, so a failing gate
// cannot be "fixed" by changing the gate. A human can still edit them.
// Exit 2 blocks the tool call; Claude Code shows stderr to the model as the reason.
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const PROTECTED = [
  "security/invariants.json",
  "scripts/security-diff-guard.mjs",
  "scripts/security-semantic.mjs",
  "scripts/check-invariants.mjs",
  "scripts/mutate-security.mjs",
  "scripts/security-mutants.json",
  ".zap/rules.tsv",
  ".github/workflows/",
  ".claude/hooks/",
  ".claude/settings.json",
];

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0); // unreadable input: no decision, normal permission flow applies
}

const filePath = input?.tool_input?.file_path;
if (!filePath) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const rel = relative(root, resolve(root, filePath)).split("\\").join("/");

const hit = PROTECTED.find((p) => (p.endsWith("/") ? rel.startsWith(p) : rel === p));
if (hit) {
  process.stderr.write(
    `Blocked: ${rel} is a security gate (${hit}). AGENTS.md section 5: never edit a gate, invariant or ZAP exception to make a check pass. ` +
      `Fix the code, or stop and ask the human to change the gate themselves.\n`,
  );
  process.exit(2);
}
process.exit(0);
