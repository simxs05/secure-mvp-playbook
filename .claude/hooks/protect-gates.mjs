#!/usr/bin/env node
// PreToolUse hook (sample, opt-in via .claude/settings.example.json).
// Blocks the agent from editing the files that define the security gates, so a failing gate
// cannot be "fixed" by changing the gate. A human can still edit them.
// Exit 2 blocks the tool call; Claude Code shows stderr to the model as the reason.
import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const PROTECTED = [
  "security/invariants.json",
  "scripts/security-diff-guard.mjs",
  "scripts/security-semantic.mjs",
  "scripts/check-invariants.mjs",
  "scripts/mutate-security.mjs",
  "scripts/security-mutants.json",
  "scripts/security-mutants.supabase.json",
  "scripts/security-mutants.vercel.json",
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

const filePath = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path;
if (!filePath) process.exit(0);

/**
 * Real path of p: the longest prefix that exists goes through realpath (so symlinks and `..` are resolved),
 * the part that does not exist yet (a new file) is appended as written.
 */
function canonical(p) {
  let cur = resolve(p);
  const tail = [];
  for (;;) {
    try {
      return join(realpathSync.native(cur), ...tail.reverse());
    } catch {
      const parent = dirname(cur);
      if (parent === cur) return resolve(p);
      tail.push(basename(cur));
      cur = parent;
    }
  }
}

/**
 * Comparable form of a repo-relative path. Lower case, because macOS and Windows file systems are
 * case-insensitive by default (Security/Invariants.json is the same file). Trailing dots and spaces are
 * dropped per segment and an NTFS ::$DATA stream suffix is removed, because Windows ignores them too.
 */
const comparable = (rel) =>
  rel
    .split("\\").join("/")
    .toLowerCase()
    .replace(/::\$data$/, "")
    .split("/")
    .map((seg) => (seg === "." || seg === ".." ? seg : seg.replace(/[. ]+$/, "")))
    .join("/");

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const rootReal = canonical(root);
const rel = relative(rootReal, canonical(resolve(root, filePath))).split("\\").join("/");
const cmp = comparable(rel);

const hit = PROTECTED.find((p) => (p.endsWith("/") ? cmp.startsWith(p.toLowerCase()) : cmp === p.toLowerCase()));
if (hit) {
  process.stderr.write(
    `Blocked: ${rel} is a security gate (${hit}). AGENTS.md section 5: never edit a gate, invariant or ZAP exception to make a check pass. ` +
      `Fix the code, or stop and ask the human to change the gate themselves.\n`,
  );
  process.exit(2);
}
process.exit(0);
