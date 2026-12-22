#!/usr/bin/env node
/**
 * Builds security-evidence.json and security-evidence.md: for each invariant in security/invariants.json,
 * whether its evidence tests actually ran and passed in THIS run.
 *
 *   node scripts/security-evidence.mjs \
 *     --vitest worker=worker-results.json --vitest vercel=vercel-results.json \
 *     --tap privacy-audit=privacy-audit.tap \
 *     [--require worker,vercel,privacy-audit] [--fail-on-fail] [--out security-evidence.json] [--md security-evidence.md]
 *
 * Inputs: Vitest JSON reports (`vitest run --reporter=json --outputFile.json=...`) and TAP output
 * (`node --test --test-reporter=tap`, or verbose pgTAP output). Each evidence test is passed, failed,
 * skipped or not-run. An invariant is "pass" only if every one of its evidence tests ran and passed,
 * "fail" if any failed, and "unknown" otherwise. Nothing that did not run is ever reported as passing.
 *
 * Exit code: 0, or 1 with --fail-on-fail when an invariant fails or a --require'd suite has a test
 * that did not run. 2 on usage errors. No dependencies.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const LIMITS = [
  "A pass means the named tests ran and passed in this run. It does not prove the invariant holds in a deployed app, only in the example code under test.",
  "Tests check the cases someone thought of. An invariant can be broken in a way no evidence test covers.",
  "Suites with no results in this run are unknown, never pass. pgTAP (supabase) results come from the pgtap job in security-gates.yml as a TAP artifact; if that job failed to produce it, the database invariants are unknown, not pass.",
  "TAP results are matched by test title within a suite, not by file, because TAP does not name the file.",
  "The diff guard and this report look for known patterns. They do not replace code review, the threat model or a penetration test.",
  "Platform settings (Supabase dashboard, Vercel and Cloudflare configuration, DNS, secrets) are not covered by this report; tools/platform-check verifies them against the live APIs (docs/25-platform-and-runtime-checks.md).",
];

const norm = (p) => p.split(sep).join("/");

/** Vitest (Jest-compatible) JSON report -> Map("file\u0000title" -> status[]). */
export function parseVitestJson(json, root) {
  const out = new Map();
  for (const file of json.testResults ?? []) {
    const rel = norm(isAbsolute(file.name) ? relative(root, file.name) : file.name);
    for (const a of file.assertionResults ?? []) {
      const status = a.status === "passed" ? "passed" : a.status === "failed" ? "failed" : "skipped";
      const key = `${rel}\u0000${a.title}`;
      out.set(key, [...(out.get(key) ?? []), status]);
    }
    // A file that failed to load has no assertions; remember it so its tests count as failed, not missing.
    if ((file.assertionResults ?? []).length === 0 && file.status === "failed") out.set(`${rel}\u0000*`, ["failed"]);
  }
  return out;
}

/** TAP text -> Map(title -> status[]). Handles node:test (with nested subtests) and pgTAP lines. */
export function parseTap(text) {
  const out = new Map();
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(not ok|ok)\b(?:\s+\d+)?(?:\s+-)?\s*(.*)$/);
    if (!m) continue;
    let title = m[2];
    let directive = null;
    const d = title.match(/^(.*?)\s+#\s*(SKIP|TODO)\b.*$/i);
    if (d) (title = d[1]), (directive = d[2].toUpperCase());
    title = title.replace(/\\#/g, "#").replace(/\\\\/g, "\\").trim();
    if (!title) continue;
    const status = directive ? "skipped" : m[1] === "ok" ? "passed" : "failed";
    out.set(title, [...(out.get(title) ?? []), status]);
  }
  return out;
}

function combine(statuses) {
  if (!statuses || statuses.length === 0) return "not-run";
  if (statuses.includes("failed")) return "failed";
  if (statuses.every((s) => s === "passed")) return "passed";
  return "skipped";
}

/**
 * results: { [suite]: { kind: "vitest", map } | { kind: "tap", map } }.
 * Returns the evidence report object (without commit metadata).
 */
export function evaluate(doc, results) {
  const invariants = doc.invariants.map((inv) => {
    const evidence = inv.evidence.map((ev) => {
      const r = results[ev.suite];
      let status = "not-run";
      if (r?.kind === "vitest") {
        status = combine(r.map.get(`${norm(ev.file)}\u0000${ev.test}`));
        if (status === "not-run" && r.map.has(`${norm(ev.file)}\u0000*`)) status = "failed";
      } else if (r?.kind === "tap") {
        status = combine(r.map.get(ev.test));
      }
      return { suite: ev.suite, file: ev.file, test: ev.test, status };
    });
    const status = evidence.some((e) => e.status === "failed") ? "fail" : evidence.every((e) => e.status === "passed") ? "pass" : "unknown";
    return { id: inv.id, title: inv.title, severity: inv.severity, asvs: inv.asvs, status, evidence };
  });
  const count = (s) => invariants.filter((i) => i.status === s).length;
  return { summary: { total: invariants.length, pass: count("pass"), fail: count("fail"), unknown: count("unknown") }, invariants };
}

export function toMarkdown(report) {
  const icon = { pass: "pass", fail: "**FAIL**", unknown: "unknown" };
  const lines = [];
  lines.push("# Security evidence");
  lines.push("");
  lines.push(`Commit \`${report.commit}\`, generated ${report.date}.`);
  lines.push("");
  const s = report.summary;
  lines.push(`**${s.pass} pass, ${s.fail} fail, ${s.unknown} unknown** out of ${s.total} invariants.`);
  lines.push("");
  lines.push(`Suites with results in this run: ${report.suitesRun.length ? report.suitesRun.join(", ") : "none"}.`);
  lines.push("");
  lines.push("| Invariant | Severity | Status | Evidence passed | Not run or skipped |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const inv of report.invariants) {
    const passed = inv.evidence.filter((e) => e.status === "passed").length;
    const missing = [...new Set(inv.evidence.filter((e) => e.status === "not-run" || e.status === "skipped").map((e) => e.suite))];
    lines.push(`| ${inv.id} ${inv.title.replace(/\\/g, "\\\\").replace(/\|/g, "\\|")} | ${inv.severity} | ${icon[inv.status]} | ${passed} / ${inv.evidence.length} | ${missing.join(", ") || "none"} |`);
  }
  const failed = report.invariants.flatMap((i) => i.evidence.filter((e) => e.status === "failed").map((e) => ({ id: i.id, ...e })));
  if (failed.length) {
    lines.push("");
    lines.push("## Failed evidence");
    lines.push("");
    for (const f of failed) lines.push(`- ${f.id}: ${f.file}: "${f.test}"`);
  }
  lines.push("");
  lines.push("## Limits");
  lines.push("");
  for (const l of report.limits) lines.push(`- ${l}`);
  lines.push("");
  return lines.join("\n");
}

function commitSha(root) {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}

export function main(argv = process.argv.slice(2)) {
  const here = fileURLToPath(new URL(".", import.meta.url));
  let root = resolve(here, "..");
  let invPath = null;
  let out = "security-evidence.json";
  let md = "security-evidence.md";
  let failOnFail = false;
  let sha = null;
  let required = [];
  const inputs = [];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === "--vitest" || k === "--tap") {
      const eq = (v ?? "").indexOf("=");
      if (eq <= 0) {
        console.error(`${k} expects suite=path`);
        return 2;
      }
      inputs.push({ kind: k.slice(2), suite: v.slice(0, eq), path: v.slice(eq + 1) });
      i++;
    } else if (k === "--root") (root = resolve(v)), i++;
    else if (k === "--invariants") (invPath = resolve(v)), i++;
    else if (k === "--out") (out = v), i++;
    else if (k === "--md") (md = v), i++;
    else if (k === "--sha") (sha = v), i++;
    else if (k === "--require") (required = v.split(",").map((x) => x.trim()).filter(Boolean)), i++;
    else if (k === "--fail-on-fail") failOnFail = true;
    else {
      console.error(`unknown argument: ${k}`);
      return 2;
    }
  }
  const doc = JSON.parse(readFileSync(invPath ?? join(root, "security/invariants.json"), "utf8"));

  const results = {};
  const problems = [];
  for (const input of inputs) {
    if (!doc.suites?.[input.suite]) {
      console.error(`unknown suite "${input.suite}" (known: ${Object.keys(doc.suites ?? {}).join(", ")})`);
      return 2;
    }
    let text;
    try {
      text = readFileSync(input.path, "utf8");
    } catch {
      problems.push(`no results file for suite "${input.suite}" at ${input.path}: its tests are not-run`);
      continue;
    }
    try {
      results[input.suite] = input.kind === "vitest" ? { kind: "vitest", map: parseVitestJson(JSON.parse(text), root) } : { kind: "tap", map: parseTap(text) };
    } catch (e) {
      problems.push(`cannot parse results for suite "${input.suite}" (${input.path}): ${e.message}`);
    }
  }

  const report = {
    commit: sha ?? commitSha(root),
    date: new Date().toISOString(),
    suitesRun: Object.keys(results).sort(),
    ...evaluate(doc, results),
    inputProblems: problems,
    limits: LIMITS,
  };
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  writeFileSync(md, toMarkdown(report));

  const s = report.summary;
  console.log(`security-evidence: ${s.pass} pass, ${s.fail} fail, ${s.unknown} unknown (of ${s.total}). Wrote ${out} and ${md}.`);
  for (const p of problems) console.error(`  warning: ${p}`);

  const errors = [];
  for (const inv of report.invariants.filter((x) => x.status === "fail")) errors.push(`${inv.id} fails: ${inv.evidence.filter((e) => e.status === "failed").map((e) => `"${e.test}"`).join(", ")}`);
  for (const suite of required) {
    if (!results[suite]) errors.push(`required suite "${suite}" has no results`);
    for (const inv of report.invariants)
      for (const e of inv.evidence) if (e.suite === suite && (e.status === "not-run" || e.status === "skipped")) errors.push(`${inv.id}: required suite "${suite}" did not run "${e.test}" (${e.status})`);
  }
  if (failOnFail && errors.length) {
    for (const e of [...new Set(errors)]) console.error(`  - ${e}`);
    return 1;
  }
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
