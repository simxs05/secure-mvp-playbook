#!/usr/bin/env node
/**
 * env-audit: checks a repository for plaintext secret-handling smells (docs/28-team-secrets-and-access.md).
 *
 *   node scripts/env-audit.mjs                 # audit the current directory
 *   node scripts/env-audit.mjs path/to/repo    # audit another directory
 *   node scripts/env-audit.mjs --json          # machine-readable output
 *
 * Rules:
 *   committed-env        a real env file is in the repo (.env, .env.production, .dev.vars...), not an example
 *   env-not-ignored      the root .gitignore does not ignore .env (or ignores it and then re-includes it)
 *   example-real-value   an example env file (.env.example, .dev.vars.example...) holds a value that looks real
 *   secret-in-docs       a Markdown or text file contains a string shaped like a real provider key
 *
 * It is a heuristic, not a secret scanner: run gitleaks or your code host's secret scanning as well.
 * Inside a git work tree only tracked files are checked (`git ls-files`); elsewhere it walks the tree,
 * skipping node_modules, .git and build output. Exit code: 0 clean, 1 findings, 2 usage error. No dependencies.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// ---------- file classes ----------

const EXAMPLE_SUFFIX = /\.(example|sample|template|dist|defaults|schema)$/i;
const ENV_NAME = /^(\.env(\..+)?|\.dev\.vars(\..+)?|.+\.env(\.(example|sample|template))?)$/i;

/** A file that holds environment values: .env, .env.local, .dev.vars, prod.env, and their examples. */
export const isEnvFile = (path) => ENV_NAME.test(basename(path));
/** An env file meant to be committed: a template with names and placeholders only. */
export const isExampleEnv = (path) => isEnvFile(path) && EXAMPLE_SUFFIX.test(basename(path));
const isDoc = (path) => /\.(md|mdx|markdown|txt|rst|adoc)$/i.test(path);

// ---------- what a real secret looks like ----------

/** Provider key shapes. Kept specific so placeholders like `sk_live_xxx` do not match. */
export const KEY_PATTERNS = [
  { name: "Stripe live secret key", re: /\b[sr]k_live_[0-9A-Za-z]{20,}\b/ },
  { name: "Anthropic API key", re: /\bsk-ant-[0-9A-Za-z_-]{20,}/ },
  { name: "OpenAI API key", re: /\bsk-(proj-)?[0-9A-Za-z_-]{32,}/ },
  { name: "GitHub token", re: /\b(gh[pousr]_[0-9A-Za-z]{36,}|github_pat_[0-9A-Za-z_]{40,})\b/ },
  { name: "Slack token", re: /\bxox[abpors]-[0-9A-Za-z-]{20,}/ },
  { name: "Slack webhook URL", re: /(?:^|[^\w.-])hooks\.slack\.com\/services\/T[0-9A-Z]+\/B[0-9A-Z]+\/[0-9A-Za-z]{20,}/ },
  { name: "AWS access key ID", re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "SendGrid API key", re: /\bSG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}/ },
  { name: "Resend API key", re: /\bre_[0-9A-Za-z]{8,}_[0-9A-Za-z]{16,}/ },
  { name: "1Password service account token", re: /\bops_[0-9A-Za-z_-]{40,}/ },
  { name: "Private key block", re: /-----BEGIN ([A-Z]+ )?PRIVATE KEY-----/ },
  { name: "JSON Web Token", re: /\beyJ[0-9A-Za-z_-]{10,}\.eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}/ },
  { name: "Database URL with a password", re: /\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis):\/\/[^:\s/]+:[^@\s]{6,}@/ },
];

/** Words that mark a value as a placeholder, not a secret. */
const PLACEHOLDER = /(example|placeholder|changeme|change-me|your[-_ ]|xxx|\.\.\.|<[^>]*>|\{\{|\$\{|dummy|sample|redacted|not-a-real|fake|test-only|dev-only|todo)/i;

/** Shannon entropy in bits per character. */
export function entropy(s) {
  const counts = new Map();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) h -= (n / s.length) * Math.log2(n / s.length);
  return h;
}

/** Returns the reason a value looks like a real secret, or null. */
export function looksReal(value) {
  const v = value.trim();
  if (!v || PLACEHOLDER.test(v)) return null;
  for (const p of KEY_PATTERNS) if (p.re.test(v)) return p.name;
  // Long, random-looking, no spaces: a generated secret. URLs and paths are allowed through.
  if (v.length >= 24 && !/\s/.test(v) && !/^[a-z]+:\/\//i.test(v) && !v.includes("/") && entropy(v) >= 3.5) {
    return "high-entropy value";
  }
  return null;
}

/** Parses KEY=value lines; strips `export`, quotes and unquoted trailing comments. */
export function parseEnv(text) {
  const out = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const m = raw.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/);
    if (!m) return;
    let value = m[2];
    const q = value.match(/^(['"`])(.*)\1\s*(#.*)?$/);
    if (q) value = q[2];
    else value = value.replace(/\s+#.*$/, "").replace(/^#.*$/, "");
    out.push({ key: m[1], value: value.trim(), line: i + 1 });
  });
  return out;
}

// ---------- .gitignore ----------

function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") re += glob[i + 1] === "*" ? (i++, ".*") : "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** Whether root .gitignore content ignores a root-level file of this name (last matching rule wins). */
export function gitignoreIgnores(content, name) {
  let ignored = false;
  for (let line of content.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    const negate = line.startsWith("!");
    if (negate) line = line.slice(1);
    if (line.endsWith("/")) continue; // directory-only rule
    line = line.replace(/^\//, "").replace(/^\*\*\//, "");
    if (line.includes("/")) continue; // path rule, not a root file name
    if (globToRegex(line).test(name)) ignored = !negate;
  }
  return ignored;
}

// ---------- file listing ----------

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", ".wrangler", ".vercel", "coverage", ".turbo", "fixtures"]);  // test fixtures are deliberately insecure (tools/audit, tests/adversarial)

function walk(root, dir = root, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full, { throwIfNoEntry: false });
    if (!st) continue;
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(root, full, out);
    } else if (st.isFile()) out.push(relative(root, full).split(sep).join("/"));
  }
  return out;
}

/** Tracked files when `root` is the top of a git work tree, otherwise every file under it. */
export function listFiles(root) {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (realpathSync(top) === realpathSync(root)) {
      return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 }).split("\0").filter(Boolean).filter((f) => !f.split("/").some((seg) => SKIP_DIRS.has(seg)));
    }
  } catch {
    // not a git work tree: fall through to a directory walk
  }
  return walk(root);
}

// ---------- the audit ----------

export const SUGGESTIONS = [
  "Keep real values in a secret manager and inject them at runtime instead of keeping a plaintext .env:",
  "  op run --env-file=.env.tpl -- npm run dev     # 1Password: .env.tpl holds op://vault/item/field references",
  "  infisical run -- npm run dev                  # Infisical (newer CLIs also document `infisical secrets-manager run`)",
  "  doppler run -- npm run dev                    # Doppler",
  "  dotenvx run -- npm run dev                    # dotenvx: commit only the encrypted .env, keep .env.keys out of git",
  "Rotate any real value that was ever committed, even after deleting it: git history keeps it.",
];

/** Audits a directory. Returns a list of { rule, file, line?, message }. */
export function audit(root, files = listFiles(root)) {
  const findings = [];
  const read = (f) => {
    try {
      return readFileSync(join(root, f), "utf8");
    } catch {
      return null;
    }
  };

  for (const f of files) {
    if (isEnvFile(f) && !isExampleEnv(f)) {
      findings.push({ rule: "committed-env", file: f, message: "real env file in the repository; remove it, rotate its values, add it to .gitignore" });
    }
  }

  const gi = existsSync(join(root, ".gitignore")) ? readFileSync(join(root, ".gitignore"), "utf8") : "";
  if (!gitignoreIgnores(gi, ".env")) {
    findings.push({ rule: "env-not-ignored", file: ".gitignore", message: gi ? ".env is not ignored (add `.env` and `.env.*`, then `!.env.example`)" : "no .gitignore; create one that ignores `.env` and `.env.*`" });
  }

  for (const f of files.filter(isExampleEnv)) {
    const text = read(f);
    if (text == null) continue;
    for (const { key, value, line } of parseEnv(text)) {
      const why = looksReal(value);
      if (why) findings.push({ rule: "example-real-value", file: f, line, message: `${key} looks like a real value (${why}); use an empty value or a placeholder` });
    }
  }

  for (const f of files.filter(isDoc)) {
    const text = read(f);
    if (text == null) continue;
    text.split(/\r?\n/).forEach((l, i) => {
      if (PLACEHOLDER.test(l)) return;
      const hit = KEY_PATTERNS.find((p) => p.re.test(l));
      if (hit) findings.push({ rule: "secret-in-docs", file: f, line: i + 1, message: `${hit.name} in documentation; replace with a placeholder and rotate the key` });
    });
  }
  return findings;
}

export function format(findings) {
  if (!findings.length) return "env-audit: no plaintext secret-handling smells found.";
  const lines = findings.map((x) => `  [${x.rule}] ${x.file}${x.line ? `:${x.line}` : ""}  ${x.message}`);
  return [`env-audit: ${findings.length} finding(s)`, ...lines, "", ...SUGGESTIONS].join("\n");
}

export function main(argv, { log = console.log, error = console.error } = {}) {
  const args = argv.filter((a) => !a.startsWith("--"));
  const flags = argv.filter((a) => a.startsWith("--"));
  const unknown = flags.filter((f) => f !== "--json");
  if (unknown.length || args.length > 1) {
    error("usage: node scripts/env-audit.mjs [dir] [--json]");
    return 2;
  }
  const root = resolve(args[0] ?? ".");
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    error(`env-audit: not a directory: ${root}`);
    return 2;
  }
  const findings = audit(root);
  log(flags.includes("--json") ? JSON.stringify({ findings }, null, 2) : format(findings));
  return findings.length ? 1 : 0;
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

if (isMainModule()) {
  process.exitCode = main(process.argv.slice(2));
}
