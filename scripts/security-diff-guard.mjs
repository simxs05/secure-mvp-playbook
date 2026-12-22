#!/usr/bin/env node
/**
 * Security diff guard: scans the lines a change ADDS (and, for a few rules, the lines it REMOVES)
 * and fails on patterns that weaken security. Meant for pull requests and for AI coding agents,
 * so a regression cannot slip through as a "small fix".
 *
 *   node scripts/security-diff-guard.mjs                     # diff origin/main...HEAD
 *   node scripts/security-diff-guard.mjs --base main         # another base ref
 *   node scripts/security-diff-guard.mjs --worktree          # also include uncommitted changes and new untracked (not ignored) files
 *   git diff main | node scripts/security-diff-guard.mjs --diff-file -
 *   node scripts/security-diff-guard.mjs --list-rules
 *   node scripts/security-diff-guard.mjs --no-semantic          # skip the whole-file layer (scripts/security-semantic.mjs)
 *
 * Exceptions: put `security-guard: allow <rule-id> -- <reason>` in a comment on the flagged line or on
 * the added line directly above it. The reason must not be empty. For rules about removed lines, the
 * comment can be on any added line of the diff (in JSON, inside a string value).
 *
 * Exit code: 0 clean, 1 violations found, 2 usage or git error. No dependencies.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/**
 * The semantic layer lives in its own file. Loaded synchronously with require(esm) (Node 20.19+, 22.12+) and
 * optional, so a copy of this script without scripts/security-semantic.mjs still runs its line rules.
 */
function loadSemantic() {
  try {
    return createRequire(import.meta.url)("./security-semantic.mjs");
  } catch {
    return null;
  }
}
const SEMANTIC = loadSemantic();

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

/**
 * Splits consecutive added SQL lines into statements, aware of quotes, comments and dollar-quoted bodies
 * ($$ ... $$, $fn$ ... $fn$), so a function body with semicolons stays one statement. `text` keeps the
 * statement without comments; `outside` is the same with dollar-quoted bodies blanked out.
 */
export function sqlStatementsQuoted(added) {
  const stmts = [];
  let buf = "";
  let outside = "";
  let start = null;
  let lines = [];
  let prev = null;
  let dollar = null; // the open dollar-quote tag, such as "$$" or "$fn$"
  let quote = false; // inside '...'
  let block = false; // inside /* ... */
  const flush = () => {
    if (buf.trim()) stmts.push({ line: start, lines, text: buf, outside });
    buf = "";
    outside = "";
    start = null;
    lines = [];
  };
  for (const a of added) {
    if (prev !== null && a.line !== prev + 1) {
      flush(); // a gap: the statement continues in lines we cannot see
      dollar = null;
      quote = false;
      block = false;
    }
    prev = a.line;
    const t = a.text;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (block) {
        if (t.startsWith("*/", i)) (block = false), i++;
        continue;
      }
      if (dollar) {
        if (t.startsWith(dollar, i)) {
          buf += dollar;
          outside += dollar;
          i += dollar.length - 1;
          dollar = null;
        } else buf += c;
        continue;
      }
      if (quote) {
        buf += c;
        outside += c;
        if (c === "'") quote = false;
        continue;
      }
      if (t.startsWith("--", i)) break;
      if (t.startsWith("/*", i)) {
        block = true;
        i++;
        continue;
      }
      if (start === null && c.trim()) start = a.line;
      if (start !== null && !lines.includes(a.line)) lines.push(a.line);
      const tag = c === "$" ? t.slice(i).match(/^\$[A-Za-z_]*\$/) : null;
      if (tag) {
        dollar = tag[0];
        buf += dollar;
        outside += dollar + " ";
        i += dollar.length - 1;
        continue;
      }
      if (c === "'") quote = true;
      buf += c;
      outside += c;
      if (c === ";") flush();
    }
    buf += "\n";
    outside += "\n";
  }
  flush();
  return stmts;
}

/** A policy that lets every row through: USING (true) or WITH CHECK (true), for anon, authenticated or public. */
export function openPolicy(stmt) {
  if (!/^\s*(?:create|alter)\s+policy\b/i.test(stmt)) return false;
  if (!/\b(?:using|with\s+check)\s*\(\s*(?:true|1\s*=\s*1)\s*\)/i.test(stmt)) return false;
  const to = stmt.match(/\bto\s+([\s\S]*?)(?:\busing\b|\bwith\s+check\b|;|$)/i);
  if (!to) return true; // no TO clause: the policy applies to PUBLIC
  return to[1].split(",").some((r) => /^"?(?:anon|authenticated|public)"?$/i.test(r.trim()));
}

/** CREATE or ALTER FUNCTION ... SECURITY DEFINER without SET search_path (outside the function body). */
export function definerWithoutSearchPath(stmt, outside) {
  if (!/^\s*(?:create(?:\s+or\s+replace)?|alter)\s+(?:function|procedure)\b/i.test(stmt)) return false;
  return /\bsecurity\s+definer\b/i.test(outside) && !/\bset\s+search_path\b/i.test(outside);
}

/** Strips quotes and an optional schema from a SQL name: "public"."f" -> { schema: "public", name: "f" }. */
function sqlName(raw) {
  const parts = raw.replace(/"/g, "").toLowerCase().split(".");
  return parts.length > 1 ? { schema: parts[0], name: parts[1] } : { schema: null, name: parts[0] };
}

/** Names of functions the diff creates or alters as SECURITY DEFINER, across every SQL file in it. */
export function definerFunctions(files) {
  const out = new Set();
  for (const f of files.filter((x) => isSql(x.path))) {
    for (const s of sqlStatementsQuoted(f.added)) {
      const m = s.outside.match(/^\s*(?:create(?:\s+or\s+replace)?|alter)\s+(?:function|procedure)\s+((?:"[^"]+"|[\w$]+)(?:\s*\.\s*(?:"[^"]+"|[\w$]+))?)/i);
      if (m && /\bsecurity\s+definer\b/i.test(s.outside)) out.add(sqlName(m[1].replace(/\s+/g, "")).name);
    }
  }
  return out;
}

/**
 * GRANT EXECUTE on a SECURITY DEFINER function (created in the same diff) to anon, authenticated or PUBLIC.
 * A definer function runs with its owner's rights, so granting it to clients turns it into an API that
 * skips row level security: the class of bug where a rate-limit helper let anyone write any row.
 */
export function definerGrantedToClients(stmt, definers) {
  const m = stmt.match(/^\s*grant\s+(?:execute|all(?:\s+privileges)?)\s+on\s+(function|procedure|routine|all\s+(?:functions|procedures|routines)\s+in\s+schema)\s+([\s\S]*?)\bto\s+([\s\S]*?)(?:\bwith\s+grant\s+option\b|\bgranted\s+by\b|;|$)/i);
  if (!m) return false;
  if (!m[3].split(",").some((g) => /^"?(?:anon|authenticated|public)"?$/i.test(g.trim()))) return false;
  if (/^all\b/i.test(m[1])) return definers.size > 0;
  return m[2].split(/,(?![^(]*\))/).some((t) => definers.has(sqlName(t.trim().replace(/\s*\([\s\S]*$/, "").replace(/\s+/g, "")).name));
}

/**
 * CREATE TABLE in the public schema (explicit public., or unqualified in a Supabase migration) with no
 * ALTER TABLE ... ENABLE ROW LEVEL SECURITY for it anywhere in the same diff. In Supabase every public
 * table is reachable through the Data API with the anon key, so a table without RLS is world-readable.
 */
export function tablesWithoutRls(files) {
  const enabled = new Set();
  const created = [];
  for (const f of files.filter((x) => isSql(x.path))) {
    const supabase = /(^|\/)supabase\//.test(f.path);
    for (const s of sqlStatementsQuoted(f.added)) {
      const t = s.outside;
      const en = t.match(/^\s*alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?((?:"[^"]+"|[\w$]+)(?:\s*\.\s*(?:"[^"]+"|[\w$]+))?)\s+(?:enable|force)\s+row\s+level\s+security\b/i);
      if (en) enabled.add(sqlName(en[1].replace(/\s+/g, "")).name);
      const cr = t.match(/^\s*create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?((?:"[^"]+"|[\w$]+)(?:\s*\.\s*(?:"[^"]+"|[\w$]+))?)/i);
      if (!cr) continue;
      const n = sqlName(cr[1].replace(/\s+/g, ""));
      if (n.schema === "public" || (n.schema === null && supabase)) created.push({ file: f, stmt: s, name: n.name });
    }
  }
  return created.filter((c) => !enabled.has(c.name));
}

/** Client-side files: Next.js pages, components and hooks, and any file whose added lines say "use client". */
export const isClientPath = (p) =>
  isCode(p) && !isTest(p) && (/(^|\/)app\/(?:.*\/)?page\.[cm]?[jt]sx?$/.test(p) || /(^|\/)(?:components|hooks)\//.test(p));
const USE_CLIENT = /^\s*["']use client["']/;
const SERVICE_ROLE = /SUPABASE_SERVICE_ROLE(?:_KEY)?\b|\bservice[_-]?role[_-]?key\b|\bserviceRoleKey\b|\bsb_secret_/i;

// Names that suggest the random value is a secret or an identifier someone could guess.
const SECRETISH_WORDS = /token|secret|passw(?:or)?d|nonce|salt|session|csrf|uuid|api[_-]?key|invite|reset|verif/i;
const SECRETISH_NAMES = /\b(?:id|ID|key|code|otp|OTP)\b|[a-z](?:Id|ID|Key|Code|Otp|OTP)\b/;
const secretish = (t) => SECRETISH_WORDS.test(t) || SECRETISH_NAMES.test(t);

/** Returns the text of a call that starts at added line i: from the call to its closing parenthesis (max 15 lines). */
function callText(added, i, from) {
  let depth = 0;
  let out = "";
  let started = false;
  for (let k = i; k < Math.min(added.length, i + 15); k++) {
    if (k > i && added[k].line !== added[k - 1].line + 1) break;
    const t = k === i ? added[k].text.slice(from) : added[k].text;
    for (const c of t) {
      out += c;
      if (c === "(") (depth++, (started = true));
      else if (c === ")" && --depth === 0 && started) return out;
    }
    out += "\n";
  }
  return out;
}

const JWT_VERIFY = /\b(?:jwt|jsonwebtoken|JWT|jsonWebToken)\.verify\s*\(/g;
const JWT_NONE = /\balgorithms?\s*:\s*\[?\s*["'`]none["'`]/i;

// verify\w* covers verifyWebhook(), verify_signature(), a JWT library's verify(), crypto.subtle.verify() and the like.
const VERIFY_CALL = /\b(verify\w*|timingSafeEqual|checkCsrf|isAuthorizedCron|constructEvent(?:Async)?)\s*\(/g;

/**
 * kind: "line" (each added line), "sql" (each SQL statement built from added lines),
 * "file" (looks at all added lines of one file), "custom" (scan(file) returns the flagged lines or statements),
 * "removal" (compares removed with added lines).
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
    description: "Sends Access-Control-Allow-Origin * (or reflects the caller's origin) together with credentials",
    wildcard: (t) =>
      /Access-Control-Allow-Origin["']?\s*[:,=]\s*["']?\*/i.test(t) ||
      /\borigin\s*:\s*(?:["']\*["']|true\b)/.test(t) ||
      // reflecting the caller's Origin back is the same as *, but browsers then also send cookies
      /Access-Control-Allow-Origin["']?\s*[:,=]\s*[^\n]*\b(?:headers\.get\(\s*["']origin["']\s*\)|headers\.origin\b|headers\[["']origin["']\])/i.test(t) ||
      /\borigin\s*:\s*\(\s*\w*\s*,\s*(\w+)\s*\)\s*=>\s*\1\s*\(\s*null\s*,\s*true\s*\)/.test(t),
    credentials: (t) => /Access-Control-Allow-Credentials["']?\s*[:,=]\s*["']?true/i.test(t) || /\bcredentials\s*:\s*true\b/.test(t),
  },
  {
    id: "rls-open-policy",
    kind: "custom",
    applies: isSql,
    description: "Adds a row level security policy with USING (true) or WITH CHECK (true) for anon, authenticated or public",
    scan: (file) => sqlStatementsQuoted(file.added).filter((s) => openPolicy(s.text)),
  },
  {
    id: "security-definer-search-path",
    kind: "custom",
    applies: isSql,
    description: "Creates a SECURITY DEFINER function without SET search_path, so callers can hijack the names it uses",
    scan: (file) => sqlStatementsQuoted(file.added).filter((s) => definerWithoutSearchPath(s.text, s.outside)),
  },
  {
    id: "definer-granted-to-clients",
    kind: "custom",
    applies: isSql,
    description: "GRANTs EXECUTE on a SECURITY DEFINER function from this change to anon, authenticated or PUBLIC (it then runs with the owner's rights for any client, skipping RLS)",
    scan: (file, files) => {
      const definers = definerFunctions(files);
      return definers.size ? sqlStatementsQuoted(file.added).filter((s) => definerGrantedToClients(s.outside, definers)) : [];
    },
  },
  {
    id: "table-without-rls",
    kind: "custom",
    applies: isSql,
    description: "Creates a table in the public schema without ENABLE ROW LEVEL SECURITY for it in the same change",
    scan: (file, files) => tablesWithoutRls(files).filter((c) => c.file === file).map((c) => c.stmt),
  },
  {
    id: "service-role-in-client",
    kind: "custom",
    applies: (p) => isCode(p) && !isTest(p),
    description: "Uses the Supabase service-role (secret) key in a page, component, hook or \"use client\" file that can reach the browser",
    scan: (file) => {
      const client = isClientPath(file.path) || file.added.some((a) => USE_CLIENT.test(a.text));
      return client ? file.added.filter((a) => SERVICE_ROLE.test(a.text)) : [];
    },
  },
  {
    id: "insecure-random",
    kind: "custom",
    applies: (p) => isCode(p) && !isTest(p),
    description: "Uses Math.random() for a token, secret, code or id (use crypto.getRandomValues or crypto.randomUUID)", // security-guard: allow insecure-random -- rule description, not code
    scan: (file) =>
      file.added.filter((a, i) => {
        if (!/\bMath\.random\s*\(/.test(a.text)) return false;
        const near = file.added.filter((b, j) => Math.abs(j - i) <= 2 && Math.abs(b.line - a.line) <= 2).map((b) => b.text.replace(/\bMath\.random\b/g, ""));
        return near.some(secretish);
      }),
  },
  {
    id: "jwt-verify-weak",
    kind: "custom",
    applies: (p) => isCode(p) && !isTest(p),
    description: "Verifies a JWT without an explicit algorithms list, allows the none algorithm, or ignores expiry",
    scan: (file) =>
      file.added.filter((a, i) => {
        if (JWT_NONE.test(a.text) || /\bignoreExpiration\s*:\s*true\b/.test(a.text)) return true;
        for (const m of a.text.matchAll(JWT_VERIFY)) if (!/\balgorithms\s*:/.test(callText(file.added, i, m.index))) return true;
        return false;
      }),
  },
  {
    id: "tls-verify-disabled",
    kind: "line",
    applies: (p) => isConfigOrCode(p) && !isTest(p),
    description: "Turns off TLS certificate verification (rejectUnauthorized false, NODE_TLS_REJECT_UNAUTHORIZED=0, curl -k and similar)", // security-guard: allow tls-verify-disabled -- rule description, not config
    test: (t) =>
      /\brejectUnauthorized["']?\s*[:=]\s*false\b/.test(t) ||
      /\bNODE_TLS_REJECT_UNAUTHORIZED["']?\s*[:=]\s*["']?0\b/.test(t) ||
      /\bstrictSSL["']?\s*[:=]\s*false\b/.test(t) ||
      /^\s*strict-ssl\s*=\s*false\b/.test(t) ||
      /\bInsecureSkipVerify\s*:\s*true\b/.test(t) ||
      /\bverify\s*=\s*False\b/.test(t) ||
      /\bcurl\b[^\n]*\s(?:--insecure\b|-[A-Za-z]*k[A-Za-z]*(?=\s|$))/.test(t),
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
  // Whole-file rules from scripts/security-semantic.mjs. They run in main() on files read from disk, not in scanDiff.
  ...Object.entries(SEMANTIC?.SEMANTIC_RULES ?? {}).map(([id, description]) => ({ id, kind: "semantic", applies: () => false, description })),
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

export function allowedAt(file, lineNo, ruleId, extraLines = []) {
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
export function allowHint(file, lineNo, ruleId) {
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
    const reason = /(^|\/)test\/fixtures\//.test(file.path) ? "test fixture (deliberately insecure sample, never deployed)" : allowedAt(file, line, rule.id, extraLines);
    const v = { rule: rule.id, file: file.path, line, text: text.trim().slice(0, 200), message: rule.description };
    if (reason) allowed.push({ ...v, reason });
    else violations.push({ ...v, hint: allowHint(file, line, rule.id) });
  };

  for (const file of files) {
    for (const rule of RULES) {
      if (!rule.applies(file.path)) continue;
      if (rule.kind === "custom") {
        for (const hit of rule.scan(file, files)) add(rule, file, hit.line, hit.text, hit.lines);
      } else if (rule.kind.includes("sql") && isSql(file.path)) {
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
  let text = git(args);
  // The working tree also means new files that are not ignored: `git add -A && git commit` in one command
  // commits them, and a hook running before that command must see them too.
  if (worktree) {
    const top = git(["rev-parse", "--show-toplevel"]).trim();
    const untracked = git(["-C", top, "ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean);
    for (const file of untracked) text += diffNewFile(file, top);
  }
  return text;
}

/** A unified diff that adds one untracked file (git diff --no-index exits 1 when the files differ). */
function diffNewFile(file, cwd) {
  try {
    execFileSync("git", ["-C", cwd, "diff", "--no-color", "--no-ext-diff", "--unified=0", "--no-index", "--", "/dev/null", file], {
      encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
    });
    return "";
  } catch (e) {
    if (e.status === 1 && typeof e.stdout === "string") return e.stdout;
    throw e;
  }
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
  let semantic = null; // default: on for git diffs (files are on disk), off for --diff-file
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--base") base = argv[++i];
    else if (k === "--diff-file") diffFile = argv[++i];
    else if (k === "--worktree") worktree = true;
    else if (k === "--json") asJson = true;
    else if (k === "--semantic") semantic = true;
    else if (k === "--no-semantic") semantic = false;
    else if (k === "--list-rules") {
      for (const r of RULES) console.log(`${r.id.padEnd(30)} ${r.description}`);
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
  let semanticNote = null;
  if ((semantic ?? !diffFile) && !SEMANTIC) semanticNote = "semantic layer: not available (scripts/security-semantic.mjs missing or this Node cannot require ES modules)";
  else if (semantic ?? !diffFile) {
    let root = process.cwd();
    try {
      root = git(["rev-parse", "--show-toplevel"]).trim();
    } catch {
      /* not a git checkout: paths are relative to the current directory */
    }
    const sem = SEMANTIC.semanticScan(result.files, { root });
    semanticNote =
      sem.mode === "typescript"
        ? "semantic layer: TypeScript AST (from an example's node_modules)"
        : "semantic layer: regex fallback (TypeScript not found; run npm ci in examples/worker for the AST version)";
    for (const f of sem.findings) {
      const file = result.files.find((x) => x.path === f.file);
      const v = { rule: f.rule, file: f.file, line: f.line, text: String(f.text).trim().slice(0, 200), message: SEMANTIC.SEMANTIC_RULES[f.rule] };
      const reason = allowedAt(file, f.line, f.rule, f.lines);
      if (reason) result.allowed.push({ ...v, reason });
      else result.violations.push({ ...v, hint: allowHint(file, f.line, f.rule) });
    }
  }
  if (asJson) console.log(JSON.stringify({ violations: result.violations, allowed: result.allowed, files: result.files.length }, null, 2));
  else console.log(format(result, semanticNote ? `${label}; ${semanticNote}` : label));
  return result.violations.length ? 1 : 0;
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
