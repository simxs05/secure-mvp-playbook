/**
 * Semantic layer for the security diff guard (docs/24-security-gates.md, "Regex, not a parser").
 *
 * The line rules in security-diff-guard.mjs read one added line (or a few) at a time. This layer reads the
 * whole of each changed file and follows values through variables, to cover three documented blind spots:
 *
 *   insecure-random-flow     a Math.random() result stored under an innocent name, later used as a token, // security-guard: allow insecure-random -- doc comment, not code
 *                            secret, code or id
 *   service-role-via-import  a client file (page, component, hook, "use client") importing a local helper
 *                            that reads the Supabase service-role key (up to three imports deep)
 *   cors-origin-reflected    the request's Origin header stored in a variable and sent back as
 *                            Access-Control-Allow-Origin with no allowlist check on that variable
 *
 * It parses with the TypeScript compiler when one is installed under examples/worker or examples/vercel
 * (no root dependency is added). Without it, it falls back to line regexes that follow one variable, and
 * says so. A finding counts only when its source or sink line is added by the diff, so old code in a touched
 * file does not block a pull request, and the usual `security-guard: allow <rule-id> -- <reason>` works.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";

export const SEMANTIC_RULES = {
  "insecure-random-flow": "A Math.random() value reaches a token, secret, code or id through a variable (use crypto.getRandomValues or crypto.randomUUID)", // security-guard: allow insecure-random -- rule description, not code
  "service-role-via-import": "A client file imports a local helper that uses the Supabase service-role (secret) key, so the key can reach the browser bundle",
  "cors-origin-reflected": "The request Origin header is reflected into Access-Control-Allow-Origin through a variable, with no allowlist check on that variable",
};

const SECRET_WORDS = /token|secret|passw(?:or)?d|nonce|salt|session|csrf|uuid|api[_-]?key|invite|reset|verif|otp/i;
const SECRET_SHAPES = /^(?:id|ID|key|code)$|[a-z0-9](?:Id|ID|Key|Code)$|_(?:id|key|code)$/;
const SECRET_NAME = { test: (n) => SECRET_WORDS.test(n) || SECRET_SHAPES.test(n) };
const SERVICE_ROLE = /SUPABASE_SERVICE_ROLE(?:_KEY)?\b|\bservice[_-]?role[_-]?key\b|\bserviceRoleKey\b|\bsb_secret_/i;
const USE_CLIENT = /^\s*["']use client["']/m;
const ACAO = /^access-control-allow-origin$/i;
const CODE_FILE = /\.(?:[cm]?[jt]sx?)$/;
const TEST_DIR = /(?:^|\/)(?:test|tests|__tests__|spec)\//;
const TEST_NAME = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const TEST_FILE = { test: (p) => TEST_DIR.test(p) || TEST_NAME.test(p) };
/** Escapes every regex metacharacter, so an identifier like `$x` matches literally. */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLIENT_PATH = (p) => /(^|\/)app\/(?:.*\/)?page\.[cm]?[jt]sx?$/.test(p) || /(^|\/)(?:components|hooks)\//.test(p);

/** Loads the TypeScript compiler from an example's node_modules, or returns null. */
export function loadTypeScript(root) {
  for (const ex of ["examples/worker", "examples/vercel"]) {
    const pkg = join(root, ex, "package.json");
    if (!existsSync(join(root, ex, "node_modules", "typescript", "package.json"))) continue;
    try {
      return createRequire(pkg)("typescript");
    } catch {
      /* try the next one */
    }
  }
  return null;
}

// ---------- AST analysis ----------

function astFindings(ts, path, text) {
  const kind = path.endsWith("x") ? ts.ScriptKind.TSX : path.match(/\.[cm]?js$/) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const nodes = [];
  const visit = (n) => {
    nodes.push(n);
    ts.forEachChild(n, visit);
  };
  visit(sf);

  const nameText = (n) => (n && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null);
  const contains = (root, pred) => {
    let hit = null;
    const walk = (n) => {
      if (hit) return;
      if (pred(n)) hit = n;
      else ts.forEachChild(n, walk);
    };
    walk(root);
    return hit;
  };
  const refs = (root, set) => contains(root, (n) => ts.isIdentifier(n) && set.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n));

  // Every simple binding: const x = expr, x = expr.
  const binds = [];
  for (const n of nodes) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) binds.push({ name: n.name.text, init: n.initializer, node: n });
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(n.left)) binds.push({ name: n.left.text, init: n.right, node: n });
  }
  const taint = (isSource) => {
    const set = new Map(); // name -> source line
    let grew = true;
    while (grew) {
      grew = false;
      for (const b of binds) {
        if (set.has(b.name)) continue;
        const src = contains(b.init, isSource);
        const via = src ? null : refs(b.init, new Set(set.keys()));
        if (src || via) {
          set.set(b.name, src ? lineOf(src) : set.get(via.text));
          grew = true;
        }
      }
    }
    return set;
  };
  const out = [];

  // insecure-random-flow
  const isMathRandom = (n) => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "random" && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === "Math";
  const rnd = taint(isMathRandom);
  if (rnd.size) {
    const names = new Set(rnd.keys());
    const sink = (name, value, node) => {
      if (!name || !SECRET_NAME.test(name) || contains(value, isMathRandom)) return; // a direct call is already caught by the line rule insecure-random
      const r = refs(value, names);
      if (r) out.push({ rule: "insecure-random-flow", line: lineOf(node), lines: [rnd.get(r.text)], text: node.getText(sf) });
    };
    for (const n of nodes) {
      if (ts.isVariableDeclaration(n) && n.initializer) sink(nameText(n.name), n.initializer, n);
      else if (ts.isPropertyAssignment(n)) sink(nameText(n.name), n.initializer, n);
      else if (ts.isShorthandPropertyAssignment(n) && SECRET_NAME.test(n.name.text) && names.has(n.name.text)) out.push({ rule: "insecure-random-flow", line: lineOf(n), lines: [rnd.get(n.name.text)], text: n.getText(sf) });
      else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left)) sink(n.left.name.text, n.right, n);
      else if (ts.isReturnStatement(n) && n.expression) {
        let f = n.parent;
        while (f && !ts.isFunctionLike(f)) f = f.parent;
        const fname = f && f.name ? nameText(f.name) : f && ts.isVariableDeclaration(f.parent) ? nameText(f.parent.name) : null;
        sink(fname, n.expression, n);
      }
    }
  }

  // cors-origin-reflected
  const isOriginRead = (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "get" && /headers/i.test(n.expression.expression.getText(sf)))
      return n.arguments.length > 0 && /^origin$/i.test(nameText(n.arguments[0]) ?? "");
    if (ts.isPropertyAccessExpression(n) && n.name.text === "origin" && /headers$/i.test(n.expression.getText(sf))) return true;
    if (ts.isElementAccessExpression(n) && /headers$/i.test(n.expression.getText(sf))) return /^origin$/i.test(nameText(n.argumentExpression) ?? "");
    return false;
  };
  const org = taint(isOriginRead);
  if (org.size) {
    const names = new Set(org.keys());
    // A variable counts as checked if it is compared or looked up anywhere: list.includes(o), set.has(o), re.test(o), o === x.
    const checked = new Set();
    for (const n of nodes) {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ["includes", "has", "test", "indexOf", "some", "find"].includes(n.expression.name.text))
        for (const a of n.arguments) if (ts.isIdentifier(a) && names.has(a.text)) checked.add(a.text);
      if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(n.operatorToken.kind))
        for (const s of [n.left, n.right]) if (ts.isIdentifier(s) && names.has(s.text)) checked.add(s.text);
    }
    const sink = (value, node) => {
      const r = refs(value, names);
      if (r && !checked.has(r.text)) out.push({ rule: "cors-origin-reflected", line: lineOf(node), lines: [org.get(r.text)], text: node.getText(sf) });
    };
    for (const n of nodes) {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ["set", "append", "setHeader", "header"].includes(n.expression.name.text) && n.arguments.length >= 2 && ACAO.test(nameText(n.arguments[0]) ?? "")) sink(n.arguments[1], n);
      if (ts.isPropertyAssignment(n) && ACAO.test(nameText(n.name) ?? "")) sink(n.initializer, n);
    }
  }

  // Imports, for service-role-via-import.
  const imports = [];
  for (const n of nodes) {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      if (ts.isImportDeclaration(n) && n.importClause?.isTypeOnly) continue;
      imports.push({ spec: n.moduleSpecifier.text, line: lineOf(n), text: n.getText(sf) });
    }
  }
  return { findings: out, imports, useClient: sf.statements.length > 0 && ts.isExpressionStatement(sf.statements[0]) && ts.isStringLiteral(sf.statements[0].expression) && sf.statements[0].expression.text === "use client" };
}

// ---------- regex fallback ----------

function regexFindings(text) {
  const lines = text.split("\n");
  const out = [];
  const follow = (srcRe) => {
    const names = new Map();
    lines.forEach((l, i) => {
      const m = l.match(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(.*)$/) || l.match(/^\s*([A-Za-z_$][\w$]*)\s*=\s*(.*)$/);
      if (!m) return;
      if (srcRe.test(m[2])) names.set(m[1], i + 1);
      else for (const [n, at] of names) if (new RegExp(`(?<![\\w$])${esc(n)}(?![\\w$])`).test(m[2])) names.set(m[1], at);
    });
    return names;
  };
  const rnd = follow(/\bMath\.random\s*\(/);
  for (const [name, at] of rnd)
    lines.forEach((l, i) => {
      const m = l.match(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(.*)$/) || l.match(/([A-Za-z_$][\w$]*)\s*:\s*(.*)$/);
      if (m && m[1] !== name && SECRET_NAME.test(m[1]) && !/\bMath\.random\s*\(/.test(m[2]) && new RegExp(`(?<![\\w$])${esc(name)}(?![\\w$])`).test(m[2])) out.push({ rule: "insecure-random-flow", line: i + 1, lines: [at], text: l });
    });
  const org = follow(/headers\s*(?:\.get\s*\(\s*["'`]origin["'`]\s*\)|\.origin\b|\[\s*["'`]origin["'`]\s*\])/i);
  for (const [name, at] of org) {
    const id = esc(name);
    const n = new RegExp(`(?<![\\w$])${id}(?![\\w$])`);
    const guarded = new RegExp(`\\.(?:includes|has|test|indexOf)\\(\\s*${id}\\s*\\)|(?<![\\w$])${id}\\s*[!=]==?|[!=]==?\\s*${id}(?![\\w$])`).test(text);
    if (guarded) continue;
    lines.forEach((l, i) => {
      if (/access-control-allow-origin/i.test(l) && n.test(l.replace(/["'`][^"'`]*["'`]/g, ""))) out.push({ rule: "cors-origin-reflected", line: i + 1, lines: [at], text: l });
    });
  }
  const imports = [];
  lines.forEach((l, i) => {
    const m = l.match(/^\s*(?:import|export)\s+(?!type\b)[^"'`]*?from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/);
    if (m) imports.push({ spec: m[1] ?? m[2], line: i + 1, text: l });
  });
  return { findings: out, imports, useClient: USE_CLIENT.test(lines.slice(0, 5).join("\n")) };
}

// ---------- driver ----------

function resolveLocal(fromAbs, spec) {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(fromAbs), spec);
  const stem = base.replace(/\.[cm]?js$/, "");
  for (const c of [base, ...[".ts", ".tsx", ".mts", ".js", ".jsx", ".mjs"].flatMap((e) => [stem + e, join(base, "index" + e)])]) if (CODE_FILE.test(c) && existsSync(c)) return c;
  return null;
}

/** True when the helper (or something it imports, up to depth 3) reads the service-role key. */
function reachesServiceRole(abs, depth, seen) {
  if (depth > 3 || seen.has(abs)) return false;
  seen.add(abs);
  let text;
  try {
    text = readFileSync(abs, "utf8");
  } catch {
    return false;
  }
  if (SERVICE_ROLE.test(text.replace(/\/\/.*$/gm, ""))) return true;
  for (const m of text.matchAll(/(?:from|import)\s*["'](\.[^"']+)["']/g)) {
    const next = resolveLocal(abs, m[1]);
    if (next && reachesServiceRole(next, depth + 1, seen)) return true;
  }
  return false;
}

/**
 * Scans the changed files of a parsed diff. `files` is parseDiff output; file contents are read from `root`.
 * Returns { mode: "typescript" | "regex", findings: [{ rule, file, line, lines, text }] }.
 */
export function semanticScan(files, { root = process.cwd(), ts = loadTypeScript(root) } = {}) {
  const findings = [];
  for (const file of files) {
    if (!CODE_FILE.test(file.path) || TEST_FILE.test(file.path) || /(^|\/)test\/fixtures\//.test(file.path)) continue;
    const abs = join(root, file.path);
    let text;
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      continue; // deleted, or the diff came from stdin for files not on disk
    }
    const added = new Set(file.added.map((a) => a.line));
    let res;
    try {
      res = ts ? astFindings(ts, file.path, text) : regexFindings(text);
    } catch {
      res = regexFindings(text);
    }
    for (const f of res.findings) if (added.has(f.line) || f.lines.some((l) => added.has(l))) findings.push({ ...f, file: file.path });
    if (CLIENT_PATH(file.path) || res.useClient) {
      for (const imp of res.imports) {
        const target = resolveLocal(abs, imp.spec);
        if (!target || !reachesServiceRole(target, 1, new Set())) continue;
        const targetRel = relative(root, target).split(sep).join("/");
        const helperChanged = files.some((f) => f.path === targetRel && f.added.some((a) => SERVICE_ROLE.test(a.text)));
        if (added.has(imp.line) || helperChanged) findings.push({ rule: "service-role-via-import", file: file.path, line: imp.line, lines: [], text: `${imp.text.trim()}  (reaches ${targetRel})` });
      }
    }
  }
  return { mode: ts ? "typescript" : "regex", findings };
}
