#!/usr/bin/env node
/**
 * Docs consistency check: the numbers and links in the docs must match the repo.
 *
 *   (a) every "N skills" / "N Claude Code skills" claim (digits or a number word) in README.md, CLAUDE.md
 *       and docs/*.md equals the number of .claude/skills/<name>/SKILL.md files;
 *   (b) every "AGENTS.md section N" reference, in any Markdown file, points at a "## N." heading in AGENTS.md;
 *   (c) the README "N chapters" claim equals the number of docs/NN-*.md chapter files;
 *   (d) every docs/NN-*.md chapter is linked from the README;
 *   (e) the README "N invariants" claim equals the invariants in security/invariants.json;
 *   (f) the README "N ... mutants" claim equals the mutants in every scripts/security-mutants*.json;
 *   (g) every relative Markdown link, in any Markdown file, resolves to a file or folder that exists.
 *
 *   node scripts/check-docs.mjs [--root <dir>]
 *
 * Exit code 0 when everything matches, 1 with a list of problems. No dependencies.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKIP_DIRS = new Set(["node_modules", ".git", ".wrangler", "dist", ".next", "__pycache__", "test-results", "playwright-report"]);
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const NUM = `(\\d+|${WORDS.join("|")})`;
const toNumber = (s) => (/^\d+$/.test(s) ? Number(s) : WORDS.indexOf(s.toLowerCase()));
const CHAPTER_RE = /^\d{2}-[^/]+\.md$/;

/** Removes fenced code blocks and inline code, keeping line count, so examples are not checked as claims. */
export function stripCode(md) {
  const noFences = md.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, (m) => m.replace(/[^\n]/g, ""));
  return noFences.replace(/`[^`\n]*`/g, "");
}

/** All Markdown files under root, skipping dependency and build folders. Paths are relative to root. */
export function markdownFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(join(dir, e.name));
      } else if (e.isFile() && e.name.endsWith(".md")) out.push(relative(root, join(dir, e.name)).split(sep).join("/"));
    }
  };
  walk(root);
  return out.sort();
}

const read = (root, rel) => readFileSync(join(root, rel), "utf8");
const lineOf = (text, index) => text.slice(0, index).split("\n").length;

export function countSkills(root) {
  const dir = join(root, ".claude", "skills");
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(join(dir, e.name, "SKILL.md"))).length;
}

export function chapterFiles(root) {
  const dir = join(root, "docs");
  return existsSync(dir) ? readdirSync(dir).filter((f) => CHAPTER_RE.test(f)).sort() : [];
}

/** (a) skill-count claims. */
export function checkSkillClaims(root) {
  const errors = [];
  const n = countSkills(root);
  const files = ["README.md", "CLAUDE.md", ...(existsSync(join(root, "docs")) ? readdirSync(join(root, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`) : [])];
  const re = new RegExp(`(?:\\[)?\\b${NUM}\\s+(?:Claude Code\\s+)?skills\\b`, "gi");
  for (const f of files) {
    if (!existsSync(join(root, f))) continue;
    const text = stripCode(read(root, f));
    for (const m of text.matchAll(re)) {
      const claimed = toNumber(m[1]);
      if (claimed !== n) errors.push(`${f}:${lineOf(text, m.index)}: says "${m[0].replace(/^\[/, "")}" but .claude/skills has ${n} SKILL.md files`);
    }
  }
  return errors;
}

/** (b) "AGENTS.md section N" references. */
export function checkAgentsSections(root, files = markdownFiles(root)) {
  const errors = [];
  const agents = existsSync(join(root, "AGENTS.md")) ? read(root, "AGENTS.md") : "";
  const sections = new Set([...agents.matchAll(/^##\s+(\d+)\./gm)].map((m) => Number(m[1])));
  const re = /AGENTS\.md(?:\]\([^)]*\))?`?,?\s+section\s+(\d+)/gi;
  for (const f of files) {
    const text = read(root, f);
    for (const m of text.matchAll(re)) {
      if (!sections.has(Number(m[1]))) errors.push(`${f}:${lineOf(text, m.index)}: refers to AGENTS.md section ${m[1]}, but AGENTS.md has no "## ${m[1]}." heading`);
    }
  }
  return errors;
}

/** (c), (d), (e), (f): README counts and the contents table. */
export function checkReadme(root) {
  const errors = [];
  if (!existsSync(join(root, "README.md"))) return ["README.md is missing"];
  const readme = read(root, "README.md");
  const text = stripCode(readme);
  const chapters = chapterFiles(root);

  const chapterClaims = [...text.matchAll(/\b(\d+)\s+chapters\b/gi)];
  if (chapterClaims.length === 0) errors.push('README.md: no "N chapters" claim found');
  for (const m of chapterClaims) if (Number(m[1]) !== chapters.length) errors.push(`README.md:${lineOf(text, m.index)}: says "${m[0]}" but docs/ has ${chapters.length} NN-*.md chapter files`);

  for (const c of chapters) if (!readme.includes(`](docs/${c})`) && !readme.includes(`](./docs/${c})`)) errors.push(`README.md: chapter docs/${c} is not linked from the contents table`);

  const invPath = join(root, "security", "invariants.json");
  if (existsSync(invPath)) {
    const n = JSON.parse(readFileSync(invPath, "utf8")).invariants?.length ?? 0;
    const claims = [...text.matchAll(/\b(\d+)\s+\[?invariants\b/gi)];
    if (claims.length === 0) errors.push('README.md: no "N invariants" claim found');
    for (const m of claims) if (Number(m[1]) !== n) errors.push(`README.md:${lineOf(text, m.index)}: says "${m[0].replaceAll("[", "")}" but security/invariants.json has ${n}`);
  }

  const scriptsDir = join(root, "scripts");
  const mutLists = existsSync(scriptsDir) ? readdirSync(scriptsDir).filter((f) => /^security-mutants(\.[a-z0-9-]+)?\.json$/.test(f)) : [];
  if (mutLists.length) {
    const n = mutLists.reduce((sum, f) => sum + (JSON.parse(readFileSync(join(scriptsDir, f), "utf8")).mutants?.length ?? 0), 0);
    const claims = [...text.matchAll(/\b(\d+)\s+(?:targeted\s+)?(?:security\s+)?mutants\b/gi)];
    if (claims.length === 0) errors.push('README.md: no "N mutants" claim found');
    for (const m of claims) if (Number(m[1]) !== n) errors.push(`README.md:${lineOf(text, m.index)}: says "${m[0]}" but ${mutLists.length === 1 ? `scripts/${mutLists[0]} has` : `scripts/security-mutants*.json have`} ${n}`);
  }
  return errors;
}

/** Relative link targets in a Markdown text: inline links and images, outside code. */
export function relativeLinks(md) {
  const text = stripCode(md);
  const out = [];
  for (const m of text.matchAll(/!?\[(?:[^\]\n]|\][^(\n])*?\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    const target = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#") || target.startsWith("//")) continue;
    out.push({ target, line: lineOf(text, m.index) });
  }
  return out;
}

/** (g) every relative link resolves. */
export function checkLinks(root, files = markdownFiles(root)) {
  const errors = [];
  const realRoot = realpathSync(root);
  for (const f of files) {
    for (const { target, line } of relativeLinks(read(root, f))) {
      let path = target.split("#")[0].split("?")[0];
      if (!path) continue;
      try {
        path = decodeURIComponent(path);
      } catch {
        errors.push(`${f}:${line}: link target "${target}" is not valid URL encoding`);
        continue;
      }
      const abs = path.startsWith("/") ? join(root, path) : resolve(root, dirname(f), path);
      const rel = relative(realRoot, existsSync(abs) ? realpathSync(abs) : abs);
      if (!existsSync(abs)) errors.push(`${f}:${line}: link target "${target}" does not exist`);
      else if (rel.startsWith("..")) errors.push(`${f}:${line}: link target "${target}" points outside the repository`);
      else statSync(abs);
    }
  }
  return errors;
}

export function checkDocs(root) {
  const files = markdownFiles(root);
  return [...checkSkillClaims(root), ...checkAgentsSections(root, files), ...checkReadme(root), ...checkLinks(root, files)];
}

function main(argv) {
  const i = argv.indexOf("--root");
  const root = resolve(i >= 0 ? argv[i + 1] : join(HERE, ".."));
  const errors = checkDocs(root);
  if (errors.length) {
    console.error(`check-docs: ${errors.length} problem(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    return 1;
  }
  console.log(`check-docs: OK (${countSkills(root)} skills, ${chapterFiles(root).length} chapters, ${markdownFiles(root).length} Markdown files, links resolve).`);
  return 0;
}

const invokedDirectly = () => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (process.argv[1] && invokedDirectly()) process.exitCode = main(process.argv.slice(2));
