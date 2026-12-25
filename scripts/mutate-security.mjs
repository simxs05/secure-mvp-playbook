#!/usr/bin/env node
/**
 * Security mutation harness: proves the security tests catch a removed or weakened check.
 *
 * Each mutant in scripts/security-mutants.json makes ONE targeted change to a security control in the
 * Worker example (drop the CSRF origin check, accept any webhook signature, remove a tenant filter, use
 * Math.random for tokens, ...). The harness runs the Worker test suite once per mutant and requires the
 * suite to FAIL. A mutant whose suite still passes "survived": a control that can be deleted without any
 * test noticing. Every survivor is a missing test.
 *
 *   node scripts/mutate-security.mjs                    # run every mutant (needs npm ci in examples/worker)
 *   node scripts/mutate-security.mjs --check            # only validate the mutant list against the sources
 *   node scripts/mutate-security.mjs --only id1,id2     # run some mutants
 *   node scripts/mutate-security.mjs --shard 1/4        # every 4th mutant, for parallel CI jobs
 *   node scripts/mutate-security.mjs --list             # print the mutants
 *   node scripts/mutate-security.mjs --mutants scripts/security-mutants.vercel.json    # the Vercel example
 *   node scripts/mutate-security.mjs --mutants scripts/security-mutants.supabase.json  # the SQL migrations
 *                                                       # (needs PGTAP_ADMIN_URL, see examples/supabase/scripts)
 *   node scripts/mutate-security.mjs --json report.json # also write a machine-readable report
 *
 * Why not Stryker: its Vitest runner supports only Vitest's own pools (threads, forks, vmThreads, vmForks),
 * while the Worker suite runs inside workerd through @cloudflare/vitest-pool-workers. See
 * docs/24-security-gates.md, section 4.
 *
 * Safety: the real source tree is never written. The project is copied to a temporary folder
 * (node_modules is linked, not copied), mutants are applied to the copy, and the copy is deleted on exit,
 * on error and on SIGINT or SIGTERM.
 *
 * A mutant whose search string is missing, or occurs more than once, is an error (exit 2) before anything
 * runs, so a refactor cannot silently turn a mutant into a no-op.
 *
 * Exit code: 0 every mutant killed, 1 at least one survived, 2 bad mutant list, failing baseline or usage
 * error. No dependencies.
 */
import { spawn } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
export const DEFAULT_MUTANTS = join(HERE, "security-mutants.json");
const REQUIRED = ["id", "file", "search", "replace", "why"];
const SKIP_COPY = new Set(["node_modules", ".wrangler", ".git", ".next", "test-results"]);

// ---------- mutant list ----------

/** Counts non-overlapping occurrences of needle in haystack. */
export function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let n = 0;
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + needle.length)) n++;
  return n;
}

/** Applies one mutant to file content. Throws unless the search string occurs exactly once. */
export function applyMutant(content, mutant) {
  const n = countOccurrences(content, mutant.search);
  if (n !== 1) throw new Error(`mutant ${mutant.id}: search string found ${n} times in ${mutant.file} (must be exactly 1)`);
  const i = content.indexOf(mutant.search);
  return content.slice(0, i) + mutant.replace + content.slice(i + mutant.search.length);
}

/** Reads a mutant list file: { project, command?, mutants: [...] }. command replaces the default Vitest run. */
export function loadMutants(file = DEFAULT_MUTANTS) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  if (!data || !Array.isArray(data.mutants)) throw new Error(`${file}: expected an object with a "mutants" array`);
  return { project: data.project ?? null, command: data.command ?? null, mutants: data.mutants };
}

/** Returns a list of problems (empty when the list is valid against the project sources). */
export function validateMutants(mutants, projectDir) {
  const errors = [];
  const seen = new Set();
  for (const [i, m] of mutants.entries()) {
    const label = m && typeof m.id === "string" ? m.id : `#${i}`;
    for (const k of REQUIRED) if (typeof m?.[k] !== "string") errors.push(`mutant ${label}: field "${k}" must be a string`);
    if (typeof m?.id !== "string" || typeof m.file !== "string" || typeof m.search !== "string" || typeof m.replace !== "string") continue;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(m.id)) errors.push(`mutant ${label}: id must be lowercase letters, digits and dashes`);
    if (seen.has(m.id)) errors.push(`mutant ${label}: duplicate id`);
    seen.add(m.id);
    if (!m.search) errors.push(`mutant ${label}: empty search string`);
    if (m.search === m.replace) errors.push(`mutant ${label}: replacement is identical to the search string`);
    if (typeof m.why === "string" && m.why.trim().length < 10) errors.push(`mutant ${label}: "why" must explain what the mutant breaks`);
    const abs = resolve(projectDir, m.file);
    const rel = relative(projectDir, abs);
    if (isAbsolute(m.file) || rel.startsWith("..") || isAbsolute(rel)) {
      errors.push(`mutant ${label}: file "${m.file}" is outside the project`);
      continue;
    }
    if (!existsSync(abs)) {
      errors.push(`mutant ${label}: file "${m.file}" does not exist`);
      continue;
    }
    if (!m.search) continue;
    const n = countOccurrences(readFileSync(abs, "utf8"), m.search);
    if (n !== 1) errors.push(`mutant ${label}: search string found ${n} times in ${m.file} (must be exactly 1)`);
  }
  return errors;
}

/** Every nth mutant starting at the ith ("i/n", 1-based). Together the n shards cover each mutant exactly once. */
export function shardMutants(mutants, spec) {
  const m = /^(\d+)\/(\d+)$/.exec(spec ?? "");
  const [i, n] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  if (i < 1 || i > n || n > mutants.length) throw new Error(`--shard must be i/n with 1 <= i <= n <= ${mutants.length} mutants, got "${spec}"`);
  return mutants.filter((_, k) => k % n === i - 1);
}

// ---------- running ----------

const active = new Set(); // running test processes, killed if the harness is interrupted

function runCommand(command, cwd, timeoutMs) {
  return new Promise((done) => {
    const [cmd, ...args] = command;
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: process.env.CI ?? "1", FORCE_COLOR: "0" } });
    active.add(child);
    let out = "";
    const keep = (b) => {
      out += b;
      if (out.length > 200_000) out = out.slice(-100_000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("error", (e) => {
      active.delete(child);
      clearTimeout(timer);
      done({ code: -1, timedOut: false, out: String(e) });
    });
    child.on("close", (code) => {
      active.delete(child);
      clearTimeout(timer);
      done({ code: code ?? -1, timedOut, out });
    });
  });
}

/** Copies the project into a new temporary folder and links node_modules. Returns the folder. */
export function copyProject(projectDir, tmpRoot = tmpdir()) {
  mkdirSync(tmpRoot, { recursive: true });
  const work = mkdtempSync(join(tmpRoot, "mutate-security-"));
  const dest = join(work, "project");
  cpSync(projectDir, dest, { recursive: true, filter: (src) => !SKIP_COPY.has(src.split(/[\\/]/).pop()) || src === projectDir });
  const nm = join(projectDir, "node_modules");
  if (existsSync(nm)) symlinkSync(nm, join(dest, "node_modules"), "dir");
  return { work, dest };
}

const defaultCommand = (projectDir) => [process.execPath, join(projectDir, "node_modules", "vitest", "vitest.mjs"), "run", "--reporter=dot"];

/**
 * Runs the mutants. Returns { baseline, results: [{ id, file, why, status: killed|survived|timeout, ms }] }.
 * Throws (before running anything) on an invalid mutant list or a failing baseline.
 */
export async function runMutation({ projectDir, mutants, command, timeoutMs = 180_000, tmpRoot, log = () => {} }) {
  projectDir = resolve(projectDir);
  const errors = validateMutants(mutants, projectDir);
  if (errors.length) throw new Error(`invalid mutant list:\n  ${errors.join("\n  ")}`);
  command = command ?? defaultCommand(projectDir);

  const { work, dest } = copyProject(projectDir, tmpRoot);
  const cleanup = () => rmSync(work, { recursive: true, force: true });
  const onSignal = (sig) => {
    for (const c of active) c.kill("SIGKILL");
    cleanup();
    process.exit(sig === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  process.once("exit", cleanup);
  try {
    log("baseline: running the suite on the unmodified copy");
    const base = await runCommand(command, dest, timeoutMs);
    if (base.code !== 0) throw new Error(`baseline failed (exit ${base.code}${base.timedOut ? ", timed out" : ""}): fix the suite before mutating.\n${base.out.slice(-4000)}`);

    const originals = new Map();
    const results = [];
    for (const m of mutants) {
      const target = join(dest, m.file);
      if (!originals.has(m.file)) originals.set(m.file, readFileSync(target, "utf8"));
      const original = originals.get(m.file);
      const started = Date.now();
      writeFileSync(target, applyMutant(original, m));
      let r;
      try {
        r = await runCommand(command, dest, timeoutMs);
      } finally {
        writeFileSync(target, original); // restore the copy before the next mutant
      }
      const status = r.timedOut ? "timeout" : r.code === 0 ? "survived" : "killed";
      results.push({ id: m.id, file: m.file, why: m.why, status, ms: Date.now() - started });
      log(`${status.padEnd(8)} ${m.id}`);
    }
    return { results };
  } finally {
    cleanup();
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("exit", cleanup);
  }
}

// ---------- reporting ----------

export function summarize(results) {
  const killed = results.filter((r) => r.status === "killed").length;
  const timeout = results.filter((r) => r.status === "timeout").length;
  const survived = results.filter((r) => r.status === "survived");
  const detected = killed + timeout;
  const rate = results.length ? (100 * detected) / results.length : 100;
  return { total: results.length, killed, timeout, survived: survived.length, survivors: survived.map((r) => r.id), rate: Math.round(rate * 10) / 10 };
}

export function markdownReport(results) {
  const s = summarize(results);
  const lines = [
    `## Security mutation testing`,
    ``,
    `${s.killed + s.timeout} of ${s.total} mutants detected (${s.rate}%): ${s.killed} killed, ${s.timeout} timed out, ${s.survived} survived.`,
    ``,
    `| Mutant | File | Result |`,
    `| --- | --- | --- |`,
    ...results.map((r) => `| \`${r.id}\` | \`${r.file}\` | ${r.status === "survived" ? "**survived**" : r.status} |`),
  ];
  return lines.join("\n") + "\n";
}

// ---------- CLI ----------

export async function main(argv = process.argv.slice(2)) {
  let file = DEFAULT_MUTANTS;
  let projectArg = null;
  let only = null;
  let shard = null;
  let jsonOut = null;
  let command = null;
  let tmpRoot;
  let timeoutMs = 180_000;
  let mode = "run";
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--mutants") file = resolve(argv[++i]);
    else if (k === "--project") projectArg = argv[++i];
    else if (k === "--only") only = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "--shard") shard = argv[++i] ?? "";
    else if (k === "--json") jsonOut = argv[++i];
    else if (k === "--command") command = JSON.parse(argv[++i]);
    else if (k === "--tmp-root") tmpRoot = resolve(argv[++i]);
    else if (k === "--timeout") timeoutMs = Number(argv[++i]) * 1000;
    else if (k === "--check") mode = "check";
    else if (k === "--list") mode = "list";
    else {
      console.error(`unknown argument: ${k}`);
      return 2;
    }
  }
  let list;
  try {
    list = loadMutants(file);
  } catch (e) {
    console.error(`mutate-security: ${e.message}`);
    return 2;
  }
  command = command ?? list.command;
  const projectDir = resolve(projectArg ? projectArg : list.project ? resolve(dirname(file), "..", list.project) : ROOT);
  let mutants = list.mutants;
  if (only) {
    const unknown = only.filter((id) => !mutants.some((m) => m.id === id));
    if (unknown.length) {
      console.error(`mutate-security: unknown mutant id(s): ${unknown.join(", ")}`);
      return 2;
    }
    mutants = mutants.filter((m) => only.includes(m.id));
  }
  if (shard !== null) {
    try {
      mutants = shardMutants(mutants, shard);
    } catch (e) {
      console.error(`mutate-security: ${e.message}`);
      return 2;
    }
  }
  if (mode === "list") {
    for (const m of mutants) console.log(`${m.id.padEnd(40)} ${m.file}  ${m.why}`);
    return 0;
  }
  const errors = validateMutants(mutants, projectDir);
  if (errors.length) {
    console.error(`mutate-security: invalid mutant list (${file}):\n  ${errors.join("\n  ")}`);
    console.error("A source change moved or removed the code a mutant targets. Update the mutant's search string to the new code; do not delete the mutant unless the control itself was removed.");
    return 2;
  }
  if (mode === "check") {
    console.log(`mutate-security: ${mutants.length} mutant(s) valid against ${relative(process.cwd(), projectDir) || "."}.`);
    return 0;
  }
  if (!command && !existsSync(join(projectDir, "node_modules"))) {
    console.error(`mutate-security: ${projectDir}/node_modules is missing. Run npm ci there first.`);
    return 2;
  }
  let results;
  try {
    ({ results } = await runMutation({ projectDir, mutants, command, timeoutMs, tmpRoot, log: (l) => console.log(`  ${l}`) }));
  } catch (e) {
    console.error(`mutate-security: ${e.message}`);
    return 2;
  }
  const s = summarize(results);
  const md = markdownReport(results);
  console.log("\n" + md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ summary: s, results }, null, 2) + "\n");
  if (s.survived) {
    console.error(`mutate-security: ${s.survived} mutant(s) survived: ${s.survivors.join(", ")}. Each one is a control that no test protects. Add a test that fails when that control is removed.`);
    return 1;
  }
  console.log(`mutate-security: OK, every mutant was killed.`);
  return 0;
}

/** True when this file is the script Node was started with. Compares real paths on both sides: Node resolves
 * symlinks for import.meta.url but not for argv[1], so a plain comparison is false through a symlinked folder
 * and the script would silently do nothing and exit 0 (fail-open). */
function isMainModule() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) process.exitCode = await main();
