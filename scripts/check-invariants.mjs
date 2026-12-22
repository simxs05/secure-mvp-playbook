#!/usr/bin/env node
/**
 * Checks security/invariants.json against the repo:
 *   - the file parses and every invariant has an id, title, rationale, severity, ASVS ids and evidence;
 *   - ids are unique, and retired ids are not reused;
 *   - every ASVS id appears in the requirement table of docs/asvs-mapping.md;
 *   - every evidence file exists, sits inside its suite's directory, and contains the exact test title
 *     as a test name (it/test call in TS/JS, a quoted pgTAP description in SQL), and that test is not
 *     skipped or marked todo.
 *
 *   node scripts/check-invariants.mjs [--root <dir>] [--invariants <path>] [--asvs <path>]
 *
 * Exit code 0 when everything checks out, 1 with a list of problems otherwise. No dependencies.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const SEVERITIES = ["critical", "high", "medium", "low"];
const ID_RE = /^SEC-\d{3}$/;

/** Reads a JS/TS string literal body: undoes the escapes test titles realistically use. */
function unescapeJs(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (_, e) => {
    if (e[0] === "u" && e.length > 1) return String.fromCodePoint(parseInt(e.replace(/[u{}]/g, ""), 16));
    if (e[0] === "x" && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
    return { n: "\n", t: "\t", r: "\r" }[e] ?? e;
  });
}

/**
 * Test names declared in a source file, with their modifiers.
 * TS/JS: it("..."), test("..."), it.only/skip/todo/concurrent(...). SQL: every single-quoted literal,
 * because pgTAP descriptions are the last string argument of ok(), is(), throws_ok() and friends.
 */
export function extractTests(source, file) {
  const out = [];
  if (/\.sql$/i.test(file)) {
    const noComments = source.replace(/--[^\n]*/g, "");
    for (const m of noComments.matchAll(/'((?:[^']|'')*)'/g)) out.push({ title: m[1].replace(/''/g, "'"), modifier: null });
    return out;
  }
  const re = /\b(?:it|test)((?:\.(?:only|skip|todo|concurrent|fails|sequential))*)\s*\(\s*(["'`])((?:\\[\s\S]|(?!\2)[^\\])*)\2/g;
  for (const m of source.matchAll(re)) {
    const mods = m[1].split(".").filter(Boolean);
    const modifier = mods.find((x) => x === "skip" || x === "todo") ?? null;
    out.push({ title: unescapeJs(m[3]), modifier });
  }
  return out;
}

/** ASVS ids listed in the requirement-by-requirement table of docs/asvs-mapping.md. */
export function asvsIdsFrom(markdown) {
  const ids = new Set();
  for (const m of markdown.matchAll(/^\|\s*(\d+\.\d+\.\d+)\s*\|/gm)) ids.add(m[1]);
  return ids;
}

const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;

function inside(child, parent) {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

/**
 * Returns { errors: string[], stats } for an invariants document.
 * `root` is the repo root; evidence file paths are relative to it.
 */
export function checkInvariants({ root, doc, asvsIds }) {
  const errors = [];
  const stats = { invariants: 0, evidence: 0, files: new Set() };
  const cache = new Map();
  const testsIn = (abs, rel) => {
    if (!cache.has(abs)) cache.set(abs, extractTests(readFileSync(abs, "utf8"), rel));
    return cache.get(abs);
  };

  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return { errors: ["invariants file must be a JSON object"], stats };
  const suites = doc.suites && typeof doc.suites === "object" ? doc.suites : null;
  if (!suites || Object.keys(suites).length === 0) errors.push('"suites" must name at least one test suite');
  for (const [name, s] of Object.entries(suites ?? {})) {
    if (!s || !nonEmpty(s.dir)) errors.push(`suite "${name}": "dir" is required`);
    else if (!existsSync(join(root, s.dir))) errors.push(`suite "${name}": directory ${s.dir} does not exist`);
  }
  if (!Array.isArray(doc.invariants) || doc.invariants.length === 0) {
    errors.push('"invariants" must be a non-empty array');
    return { errors, stats };
  }

  const seen = new Set();
  const retired = new Set();
  for (const r of Array.isArray(doc.retired) ? doc.retired : []) {
    if (!r || !ID_RE.test(r.id ?? "")) errors.push(`retired entry has an invalid id: ${JSON.stringify(r?.id)}`);
    else if (!nonEmpty(r.reason)) errors.push(`retired ${r.id}: "reason" is required`);
    else retired.add(r.id);
  }

  doc.invariants.forEach((inv, i) => {
    const where = inv && nonEmpty(inv.id) ? inv.id : `invariants[${i}]`;
    if (!inv || typeof inv !== "object") return errors.push(`${where}: must be an object`);
    stats.invariants++;
    if (!ID_RE.test(inv.id ?? "")) errors.push(`${where}: id must look like SEC-001`);
    else if (seen.has(inv.id)) errors.push(`${where}: duplicate id`);
    else if (retired.has(inv.id)) errors.push(`${where}: id is listed as retired and cannot be reused`);
    seen.add(inv.id);
    for (const f of ["title", "rationale"]) if (!nonEmpty(inv[f])) errors.push(`${where}: "${f}" is required`);
    if (!SEVERITIES.includes(inv.severity)) errors.push(`${where}: severity must be one of ${SEVERITIES.join(", ")}`);
    if (!Array.isArray(inv.asvs) || inv.asvs.length === 0) errors.push(`${where}: "asvs" must list at least one ASVS id`);
    else for (const a of inv.asvs) if (!asvsIds.has(a)) errors.push(`${where}: ASVS ${a} is not listed in docs/asvs-mapping.md`);
    if (!Array.isArray(inv.evidence) || inv.evidence.length === 0) return errors.push(`${where}: "evidence" must list at least one test`);

    inv.evidence.forEach((ev, j) => {
      const at = `${where} evidence[${j}]`;
      stats.evidence++;
      if (!ev || !nonEmpty(ev.suite) || !nonEmpty(ev.file) || !nonEmpty(ev.test)) return errors.push(`${at}: needs suite, file and test`);
      const suite = suites?.[ev.suite];
      if (!suite) return errors.push(`${at}: unknown suite "${ev.suite}"`);
      if (isAbsolute(ev.file) || normalize(ev.file).split(sep).includes("..")) return errors.push(`${at}: file must be a repo-relative path: ${ev.file}`);
      const abs = resolve(root, ev.file);
      if (!existsSync(abs) || !statSync(abs).isFile()) return errors.push(`${at}: file not found: ${ev.file}`);
      if (nonEmpty(suite.dir) && !inside(abs, resolve(root, suite.dir))) errors.push(`${at}: ${ev.file} is outside suite "${ev.suite}" (${suite.dir})`);
      stats.files.add(ev.file);
      const matches = testsIn(abs, ev.file).filter((t) => t.title === ev.test);
      if (matches.length === 0) return errors.push(`${at}: no test titled "${ev.test}" in ${ev.file}`);
      if (matches.every((t) => t.modifier)) errors.push(`${at}: "${ev.test}" in ${ev.file} is marked .${matches[0].modifier} and never runs`);
    });
  });
  return { errors, stats };
}

function parseArgs(argv) {
  const here = dirname(fileURLToPath(import.meta.url));
  const opts = { root: resolve(here, "..") };
  for (let i = 0; i < argv.length; i++) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (k === "--root") (opts.root = resolve(v)), i++;
    else if (k === "--invariants") (opts.invariants = resolve(v)), i++;
    else if (k === "--asvs") (opts.asvs = resolve(v)), i++;
    else throw new Error(`unknown argument: ${k}`);
  }
  opts.invariants ??= join(opts.root, "security/invariants.json");
  opts.asvs ??= join(opts.root, "docs/asvs-mapping.md");
  return opts;
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  let doc;
  try {
    doc = JSON.parse(readFileSync(opts.invariants, "utf8"));
  } catch (e) {
    console.error(`check-invariants: cannot read ${opts.invariants}: ${e.message}`);
    return 1;
  }
  let asvsIds;
  try {
    asvsIds = asvsIdsFrom(readFileSync(opts.asvs, "utf8"));
  } catch (e) {
    console.error(`check-invariants: cannot read ${opts.asvs}: ${e.message}`);
    return 1;
  }
  const { errors, stats } = checkInvariants({ root: opts.root, doc, asvsIds });
  if (errors.length) {
    console.error(`check-invariants: ${errors.length} problem(s) in ${relative(opts.root, opts.invariants)}`);
    for (const e of errors) console.error(`  - ${e}`);
    return 1;
  }
  console.log(`check-invariants: OK, ${stats.invariants} invariants, ${stats.evidence} evidence references in ${stats.files.size} test files, all found.`);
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

if (isMainModule()) process.exitCode = main();
