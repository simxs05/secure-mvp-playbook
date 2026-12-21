#!/usr/bin/env node
/**
 * Security diff guard: scans the lines a change ADDS (and, for a few rules, the lines it REMOVES)
 * and fails on patterns that weaken security. Meant for pull requests and for AI coding agents,
 * so a regression cannot slip through as a "small fix".
 *
 *   node scripts/security-diff-guard.mjs                     # diff origin/main...HEAD
 *   node scripts/security-diff-guard.mjs --base main         # another base ref
 *   node scripts/security-diff-guard.mjs --worktree          # also include uncommitted changes to tracked files
 *   git diff main | node scripts/security-diff-guard.mjs --diff-file -
 *   node scripts/security-diff-guard.mjs --list-rules
 *
 * Exceptions: put `security-guard: allow <rule-id> -- <reason>` in a comment on the flagged line or on
 * the added line directly above it. The reason must not be empty. For rules about removed lines, the
 * comment can be on any added line of the diff (in JSON, inside a string value).
 *
 * Exit code: 0 clean, 1 violations found, 2 usage or git error. No dependencies.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ---------- file classes ----------

const ext = (path) => (path.match(/\.([^./]+)$/)?.[1] ?? "").toLowerCase();
const DOC_EXT = new Set(["md", "mdx", "markdown", "txt", "rst", "adoc"]);
const DATA_EXT = new Set(["diff", "patch", "snap", "lock", "svg", "png", "jpg", "jpeg", "gif", "webp", "ico", "pdf", "woff", "woff2"]);
const CODE_EXT = new Set(["js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx", "vue", "svelte", "astro"]);

export const isDoc = (p) => DOC_EXT.has(ext(p));
export const isData = (p) => DATA_EXT.has(ext(p)) || /(^|\/)package-lock\.json$/.test(p);
export const isCode = (p) => CODE_EXT.has(ext(p));
export const isSql = (p) => ext(p) === "sql";
export const isTest = (p) => /(^|\/)(test|tests|__tests__|spec)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p);
/** Config and code: everything except prose and binary or generated data. */
export const isConfigOrCode = (p) => !isDoc(p) && !isData(p);

// ---------- rules ----------

const CSP_NEXT_DIRECTIVE =
  /;|\b(?:default|style|img|connect|font|object|media|frame|child|worker|manifest|prefetch)-src\b|\b(?:base-uri|form-action|frame-ancestors|report-uri|report-to|sandbox|upgrade-insecure-requests)\b/i;

function unsafeScriptSrc(text) {
  for (const m of text.matchAll(/script-src(?:-elem|-attr)?/gi)) {
    const rest = text.slice(m.index + m[0].length);
    const cut = rest.search(CSP_NEXT_DIRECTIVE);
    const value = cut >= 0 ? rest.slice(0, cut) : rest;
    if (/'unsafe-(?:inline|eval)'/i.test(value)) return true;
  }
  return false;
}

function grantsToAnon(stmt) {
  const m = stmt.match(/\bgrant\b[\s\S]*?\bto\s+([\s\S]*?)(?:\bwith\s+grant\s+option\b|\bgranted\s+by\b|$)/i);
  if (!m) return false;
  return m[1].split(",").some((g) => /^"?(anon|public)"?$/i.test(g.trim().replace(/;$/, "")));
}

// verify\w* covers verifyWebhook(), verify_signature(), jwt.verify(), crypto.subtle.verify() and the like.
const VERIFY_CALL = /\b(verify\w*|timingSafeEqual|checkCsrf|isAuthorizedCron|constructEvent(?:Async)?)\s*\(/g;

/**
 * kind: "line" (each added line), "sql" (each SQL statement built from added lines),
 * "file" (looks at all added lines of one file), "removal" (compares removed with added lines).
 */
export const RULES = [
  {
    id: "rls-disabled",
    kind: "line+sql",
    applies: (p) => isSql(p) || isCode(p),
    description: "Turns row level security off or stops forcing it",
    test: (t) => /\b(?:disable\s+row\s+level\s+security|no\s+force\s+row\s+level\s+security)\b/i.test(t),
  },
  {
    id: "grant-to-anon",
    kind: "sql",
    applies: isSql,
    description: "GRANTs a privilege to anon or PUBLIC",
    test: grantsToAnon,
  },
  {
    id: "public-bucket",
    kind: "line+sql",
    applies: (p) => isSql(p) || isCode(p) || ext(p) === "toml",
    description: "Creates or switches a storage bucket to public",
    test: (t, path) => {
      if (isSql(path)) return /storage\s*\.\s*buckets/i.test(t) && /\bpublic\b/i.test(t) && /\btrue\b/i.test(t);
      if (ext(path) === "toml") return /^\s*public\s*=\s*true\b/i.test(t);
      return /\b(?:create|update)Bucket\s*\([^)]*\bpublic\s*:\s*true/.test(t);
    },
  },
  {
    id: "csp-unsafe-script",
    kind: "line",
    applies: (p) => isConfigOrCode(p) && !isTest(p),
    description: "Allows 'unsafe-inline' or 'unsafe-eval' in the CSP script-src (style-src is not checked)",
    test: unsafeScriptSrc,
  },
  {
    id: "next-public-secret",
    kind: "line",
    applies: isConfigOrCode,
    description: "Exposes a secret-looking variable to the browser through NEXT_PUBLIC_",
    test: (t) => /\bNEXT_PUBLIC_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|TOKEN|API_KEY|ACCESS_KEY)/.test(t),
  },
  {
    id: "dangerous-html",
    kind: "line",
    applies: isCode,
    description: "Renders raw HTML (dangerouslySetInnerHTML, innerHTML or outerHTML assignment)", // security-guard: allow dangerous-html -- rule description, not code
    test: (t) => /dangerously[S]etInnerHTML|\.(?:inner|outer)HTML\s*=(?!=)/.test(t),
  },
  {
    id: "dynamic-code",
    kind: "line",
    applies: isCode,
    description: "Runs strings as code (eval or new Function)",
    test: (t) => /(?:^|[^\w.$])eval\s*\(|\bnew\s+Function\s*\(/.test(t),
  },
  {
    id: "no-verify",
    kind: "line",
    applies: isConfigOrCode,
    description: "Skips git hooks or checks with --no-verify", // security-guard: allow no-verify -- rule description, not a command
    test: (t) => /--no-verif[y]\b/.test(t),
  },
  {
    id: "test-skip-only",
    kind: "line",
    applies: (p) => isTest(p) && isCode(p),
    description: "Skips or focuses tests (.skip, .only, xit, fit and similar), so other tests stop running",
    test: (t) => /\.(?:skip|only)\s*\(|(?:^|[^\w.$])(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(/.test(t),
  },
  {
    id: "cors-wildcard-credentials",
    kind: "file",
    applies: isConfigOrCode,
    description: "Sends Access-Control-Allow-Origin * (or reflects any origin) together with credentials",
    wildcard: (t) => /Access-Control-Allow-Origin["']?\s*[:,=]\s*["']?\*/i.test(t) || /\borigin\s*:\s*(?:["']\*["']|true)\b/.test(t),
    credentials: (t) => /Access-Control-Allow-Credentials["']?\s*[:,=]\s*["']?true/i.test(t) || /\bcredentials\s*:\s*true\b/.test(t),
  },
  {
    id: "verify-removed",
    kind: "removal",
    applies: (p) => isCode(p) || isSql(p),
    description: "Removes more signature, token or CSRF verification calls than it adds",
  },
  {
    id: "invariant-removed",
    kind: "removal",
    applies: (p) => p === "security/invariants.json",
    description: "Removes an invariant from security/invariants.json",
  },
  {
    id: "evidence-removed",
    kind: "removal",
    applies: (p) => p === "security/invariants.json",
    description: "Removes a test from an invariant's evidence in security/invariants.json",
  },
];

const RULE_IDS = new Set(RULES.map((r) => r.id));

// ---------- diff parsing ----------

/**
 * Parses a unified diff into files with added and removed lines (new and old line numbers).
 * Hunk lengths are tracked, so a removed SQL comment ("--- ...") is never mistaken for a file header.
 */
export function parseDiff(text) {
  const files = [];
  let cur = null;
  let oldLine = 0;
  let newLine = 0;
  let remOld = 0;
  let remNew = 0;
  let oldPath = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (remOld > 0 || remNew > 0) {
      if (line.startsWith("+")) (cur.added.push({ line: newLine++, text: line.slice(1) }), remNew--);
      else if (line.startsWith("-")) (cur.removed.push({ line: oldLine++, text: line.slice(1) }), remOld--);
      else if (line.startsWith(" ") || line === "") (oldLine++, newLine++, remOld--, remNew--);
      continue; // "\ No newline at end of file" and anything else inside a hunk
    }
    if (line.startsWith("diff --git ")) {
      cur = null;
      oldPath = null;
    } else if (line.startsWith("--- ")) {
      oldPath = line.slice(4).replace(/\t.*$/, "").replace(/^a\//, "");
    } else if (line.startsWith("+++ ")) {
      const p = line.slice(4).replace(/\t.*$/, "").replace(/^b\//, "");
      const deleted = p === "/dev/null";
      cur = { path: deleted ? oldPath : p, oldPath: oldPath === "/dev/null" ? null : oldPath, deleted, added: [], removed: [] };
      files.push(cur);
    } else {
      const h = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (h && cur) {
        oldLine = Number(h[1]);
        remOld = h[2] === undefined ? 1 : Number(h[2]);
        newLine = Number(h[3]);
        remNew = h[4] === undefined ? 1 : Number(h[4]);
        if (remOld === 0) oldLine++; // "-12,0" means "after line 12"; nothing is read from the old side
      }
    }
  }
  return files;
}

// ---------- allow comments ----------

const ALLOW_RE = /security-guard:\s*allow\s+([a-z][a-z0-9-]*)(?:\s+--\s*(.*))?/i;

/** Returns { rule, reason } when the line carries a well-formed allow comment, else null. */
export function parseAllow(text) {
  const m = text.match(ALLOW_RE);
  if (!m) return null;
  const reason = (m[2] ?? "").replace(/\*\/.*$|--!?>.*$/, "").replace(/["',\s]+$/, "").trim();
  return { rule: m[1].toLowerCase(), reason };
}

function allowedAt(file, lineNo, ruleId, extraLines = []) {
  const byLine = new Map(file.added.map((a) => [a.line, a.text]));
  for (const n of [lineNo, lineNo - 1, ...extraLines]) {
    const t = byLine.get(n);
    if (t === undefined) continue;
    const a = parseAllow(t);
    if (a && a.rule === ruleId && a.reason) return a.reason;
  }
  return null;
}

/** Explains why an allow comment near a violation did not count (missing reason, wrong id). */
function allowHint(file, lineNo, ruleId) {
  const byLine = new Map(file.added.map((a) => [a.line, a.text]));
  for (const n of [lineNo, lineNo - 1]) {
    const a = byLine.has(n) ? parseAllow(byLine.get(n)) : null;
    if (!a) continue;
    if (a.rule === ruleId && !a.reason) return "an allow comment is present but has no reason after --";
    if (a.rule !== ruleId) return `an allow comment names "${a.rule}", not "${ruleId}"${RULE_IDS.has(a.rule) ? "" : " (unknown rule id)"}`;
  }
  return null;
}

// ---------- scanning ----------

/** Joins consecutive added SQL lines and splits them into statements (comments stripped). */
function sqlStatements(added) {
  const stmts = [];
  let buf = "";
  let start = null;
  let lines = [];
  let prev = null;
  const flush = () => {
    if (buf.trim()) stmts.push({ line: start, lines, text: buf });
    buf = "";
    start = null;
    lines = [];
  };
  for (const a of added) {
    if (prev !== null && a.line !== prev + 1) flush(); // a gap means the statement continues in unchanged lines we cannot see
    prev = a.line;
    const code = a.text.replace(/--.*$/, "");
    let rest = code;
    while (rest.length) {
      const i = rest.indexOf(";");
      if (start === null && rest.trim()) start = a.line;
      if (!lines.includes(a.line)) lines.push(a.line);
      if (i < 0) {
        buf += rest + "\n";
        rest = "";
      } else {
        buf += rest.slice(0, i + 1);
        rest = rest.slice(i + 1);
        flush();
      }
    }
  }
  flush();
  return stmts;
}

function countCalls(lines) {
  const counts = new Map();
  for (const { text } of lines) for (const m of text.matchAll(VERIFY_CALL)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  return counts;
}

const JSON_VALUE = (key) => new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g");
function jsonValues(lines, key) {
  const out = [];
  for (const { line, text } of lines) for (const m of text.matchAll(JSON_VALUE(key))) out.push({ line, value: m[1] });
  return out;
}

/** Scans a unified diff. Returns { violations, allowed, files }. */
export function scanDiff(diffText) {
  const files = parseDiff(diffText);
  const violations = [];
  const allowed = [];
  const add = (rule, file, line, text, extraLines) => {
    const reason = allowedAt(file, line, rule.id, extraLines);
    const v = { rule: rule.id, file: file.path, line, text: text.trim().slice(0, 200), message: rule.description };
    if (reason) allowed.push({ ...v, reason });
    else violations.push({ ...v, hint: allowHint(file, line, rule.id) });
  };

  for (const file of files) {
    for (const rule of RULES) {
      if (!rule.applies(file.path)) continue;
      if (rule.kind.includes("sql") && isSql(file.path)) {
        for (const s of sqlStatements(file.added)) if (rule.test(s.text, file.path)) add(rule, file, s.line, s.text, s.lines);
      } else if (rule.kind.includes("line")) {
        for (const a of file.added) if (rule.test(a.text, file.path)) add(rule, file, a.line, a.text);
      } else if (rule.kind === "file") {
        const wild = file.added.filter((a) => rule.wildcard(a.text));
        if (wild.length && file.added.some((a) => rule.credentials(a.text))) for (const a of wild) add(rule, file, a.line, a.text);
      }
    }
  }

  // Removal rules: an allow comment anywhere in the added lines of the diff counts.
  const allAllows = files.flatMap((f) => f.added.map((a) => parseAllow(a.text)).filter((a) => a && a.reason));
  const removalAllowed = (id) => allAllows.find((a) => a.rule === id)?.reason ?? null;
  const report = (id, file, line, text) => {
    const rule = RULES.find((r) => r.id === id);
    const v = { rule: id, file, line, text: String(text).trim().slice(0, 200), message: rule.description };
    const reason = removalAllowed(id);
    if (reason) allowed.push({ ...v, reason });
    else violations.push({ ...v, hint: null });
  };

  const verifyFiles = files.filter((f) => RULES.find((r) => r.id === "verify-removed").applies(f.path));
  const removedCalls = countCalls(verifyFiles.flatMap((f) => f.removed));
  const addedCalls = countCalls(verifyFiles.flatMap((f) => f.added));
  for (const [name, n] of removedCalls) {
    if (n <= (addedCalls.get(name) ?? 0)) continue;
    const where = verifyFiles.flatMap((f) => f.removed.map((r) => ({ f, r }))).find(({ r }) => new RegExp(`\\b${name}\\s*\\(`).test(r.text));
    report("verify-removed", where.f.path, where.r.line, `${name}(): ${n} removed, ${addedCalls.get(name) ?? 0} added. ${where.r.text}`);
  }

  for (const f of files.filter((x) => x.path === "security/invariants.json" || x.oldPath === "security/invariants.json")) {
    const addedIds = new Set(jsonValues(f.added, "id").map((x) => x.value));
    for (const { line, value } of jsonValues(f.removed, "id")) if (/^SEC-/.test(value) && !addedIds.has(value)) report("invariant-removed", f.path, line, `"id": "${value}"`);
    const addedTests = new Set(jsonValues(f.added, "test").map((x) => x.value));
    for (const { line, value } of jsonValues(f.removed, "test")) if (!addedTests.has(value)) report("evidence-removed", f.path, line, `"test": "${value}"`);
  }

  return { violations, allowed, files };
}

// ---------- CLI ----------

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

export function diffFromGit(base, { worktree = false } = {}) {
  git(["rev-parse", "--verify", "--quiet", `${base}^{commit}`]);
  const mergeBase = git(["merge-base", base, "HEAD"]).trim();
  const args = ["diff", "--no-color", "--no-ext-diff", "--unified=0", "--find-renames", mergeBase];
  if (!worktree) args.push("HEAD");
  return git(args);
}

function format({ violations, allowed, files }, label) {
  const out = [];
  out.push(`security-diff-guard: scanned ${files.length} changed file(s) (${label}).`);
  for (const a of allowed) out.push(`  allowed  ${a.rule}  ${a.file}:${a.line}  reason: ${a.reason}`);
  if (!violations.length) {
    out.push("security-diff-guard: OK, no dangerous patterns in the added lines.");
    return out.join("\n");
  }
  out.push(`security-diff-guard: ${violations.length} violation(s):`);
  for (const v of violations) {
    out.push(`  ${v.rule}  ${v.file}:${v.line}`);
    out.push(`    ${v.message}`);
    out.push(`    > ${v.text}`);
    if (v.hint) out.push(`    note: ${v.hint}`);
  }
  out.push("");
  out.push("Fix the change. If it is intended and safe, add a comment on that line or the line above:");
  out.push("  security-guard: allow <rule-id> -- <why this is safe>");
  out.push("Exceptions are reviewed like code. See docs/24-security-gates.md.");
  return out.join("\n");
}

export function main(argv = process.argv.slice(2)) {
  let base = process.env.SECURITY_GUARD_BASE || "origin/main";
  let diffFile = null;
  let worktree = false;
  let asJson = false;
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--base") base = argv[++i];
    else if (k === "--diff-file") diffFile = argv[++i];
    else if (k === "--worktree") worktree = true;
    else if (k === "--json") asJson = true;
    else if (k === "--list-rules") {
      for (const r of RULES) console.log(`${r.id.padEnd(26)} ${r.description}`);
      return 0;
    } else {
      console.error(`unknown argument: ${k}`);
      return 2;
    }
  }
  let text;
  let label;
  try {
    if (diffFile) {
      text = readFileSync(diffFile === "-" ? 0 : diffFile, "utf8");
      label = diffFile === "-" ? "diff from stdin" : diffFile;
    } else {
      text = diffFromGit(base, { worktree });
      label = worktree ? `${base}...working tree` : `${base}...HEAD`;
    }
  } catch (e) {
    const detail = String(e.stderr || e.message).trim();
    console.error(`security-diff-guard: cannot get the diff against "${base}". Fetch the base branch first (git fetch origin main) or pass --base.\n${detail}`);
    return 2;
  }
  const result = scanDiff(text);
  if (asJson) console.log(JSON.stringify({ violations: result.violations, allowed: result.allowed, files: result.files.length }, null, 2));
  else console.log(format(result, label));
  return result.violations.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
