#!/usr/bin/env node
/**
 * Secure an existing (vibe-coded) app: a static first pass over a local repository.
 *
 *   node tools/audit/audit.mjs <path-to-repo>                 # Markdown report on stdout
 *   node tools/audit/audit.mjs <path> --json                  # machine-readable findings
 *   node tools/audit/audit.mjs <path> --sarif > audit.sarif   # for GitHub code scanning
 *   node tools/audit/audit.mjs <path> --fail-on medium        # exit 1 on medium or worse (default: high)
 *   node tools/audit/audit.mjs <path> --inherit               # also read .gitignore, CI, SECURITY.md and
 *                                                             # lockfiles from parent folders up to the git root
 *   node tools/audit/audit.mjs --list-rules
 *
 * It detects the stack (Next.js / Vercel, Supabase migrations, Cloudflare Workers, Express) and runs
 * heuristics mapped to the playbook's chapters. Every finding says why it matters, how to fix it, which
 * chapter to read and which example file to copy.
 *
 * It never sends anything over the network. It reads files, and runs `git check-ignore` locally when the
 * target is a git repository (pass --no-git to skip that). Secrets in the evidence are redacted.
 * It is a heuristic first pass, not a proof: it misses things and it can be wrong. Use gitleaks for real
 * secret scanning (full history), and tests for real guarantees.
 *
 * Suppress a reviewed false positive with a comment on the flagged line or the line above:
 *   // audit: allow <rule-id> -- <why this is safe>
 * Suppressions are listed in every report, so they are reviewed like code.
 *
 * Exit code: 0 below the --fail-on threshold, 1 at or above it, 2 usage error. Node 22, no dependencies.
 */
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PLAYBOOK = "https://github.com/simxs05/secure-mvp-playbook/blob/main/";
export const SEVERITIES = ["critical", "high", "medium", "low"];
const RANK = { critical: 0, high: 1, medium: 2, low: 3 };

// ---------- rule catalogue ----------

/** Every rule: severity, title, why it matters, the fix, the chapters to read and the example to copy. */
export const RULES = {
  "env-file-committed": {
    severity: "high",
    title: "An environment file with real values is in the repository (or not ignored)",
    why: "Anyone who can read the repository, a fork, a CI log or a leaked backup gets every key in it. Deleting the file later does not help: git history keeps it.",
    fix: "Remove the file from git (`git rm --cached`), add it to .gitignore, then ROTATE every value in it at the provider. Scan the full history with gitleaks.",
    docs: ["docs/06-secrets-and-keys.md"],
    example: ".gitignore",
  },
  "gitignore-env-missing": {
    severity: "medium",
    title: ".gitignore does not exclude environment files",
    why: "One `git add -A` puts your local secrets into the repository.",
    fix: "Add `.env`, `.env.*`, `!.env.example`, `.dev.vars` and `*.pem` to .gitignore.",
    docs: ["docs/06-secrets-and-keys.md"],
    example: ".gitignore",
  },
  "secret-literal": {
    severity: "high",
    title: "A secret-looking value is written in a file",
    why: "Secrets in code end up in git history, client bundles, logs and AI chat transcripts. Treat it as leaked.",
    fix: "Move it to the platform's secret store (Vercel env marked Sensitive, `wrangler secret put`, Supabase vault), read it on the server only, and rotate the old value. Confirm with gitleaks.",
    docs: ["docs/06-secrets-and-keys.md"],
    example: "examples/vercel/lib/env.ts",
  },
  "service-role-in-client": {
    severity: "critical",
    title: "The Supabase service-role key is referenced from client-side code",
    why: "The service-role key bypasses every RLS policy. If it reaches the browser bundle, anyone can read and write every row of every table.",
    fix: "Use the service-role key only in server code (route handlers, server actions, edge functions). The browser uses the anon key and RLS. Add a client-bundle secret check after `next build`.",
    docs: ["docs/15-supabase.md", "docs/06-secrets-and-keys.md"],
    example: "examples/vercel/scripts/check-client-bundle.mjs",
  },
  "public-env-secret": {
    severity: "high",
    title: "A secret-looking variable is exposed to the browser (NEXT_PUBLIC_, VITE_ or EXPO_PUBLIC_)",
    why: "Variables with a public prefix are inlined into the JavaScript every visitor downloads.",
    fix: "Rename it without the public prefix, read it only on the server, and rotate it: it has already shipped to browsers.",
    docs: ["docs/16-vercel.md", "docs/06-secrets-and-keys.md"],
    example: "examples/vercel/lib/env.ts",
  },
  "wrangler-plain-secret": {
    severity: "high",
    title: "A secret is set as a plain [vars] value in the Wrangler config",
    why: "[vars] are committed to the repository and visible in the dashboard. Secrets belong in the encrypted secret store.",
    fix: "Delete it from wrangler.toml / wrangler.jsonc, run `wrangler secret put NAME`, keep local values in a git-ignored .dev.vars, and rotate the old value.",
    docs: ["docs/06-secrets-and-keys.md", "docs/21-advanced-platforms.md"],
    example: "examples/worker/wrangler.toml",
  },
  "rls-missing": {
    severity: "critical",
    title: "A Supabase table has no row level security",
    why: "Supabase exposes the public schema through its API with the anon key, which ships in your frontend. Without RLS, anyone can read and change every row.",
    fix: "`alter table ... enable row level security; alter table ... force row level security;` then add policies scoped to the tenant, and pgTAP tests that prove another tenant sees zero rows.",
    docs: ["docs/15-supabase.md", "docs/feature-threats/README.md"],
    example: "examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql",
  },
  "rls-not-forced": {
    severity: "medium",
    title: "Row level security is enabled but not forced",
    why: "Without FORCE, the table owner (and code running as the owner, such as definer functions) skips every policy.",
    fix: "Add `alter table ... force row level security;` and a test that checks `relforcerowsecurity` for every table.",
    docs: ["docs/15-supabase.md"],
    example: "examples/supabase/supabase/tests/security.test.sql",
  },
  "policy-always-true": {
    severity: "high",
    title: "An RLS policy allows every row (`using (true)` or `with check (true)`)",
    why: "A policy that is always true is the same as no policy for the roles it covers: RLS looks on, but every row is open.",
    fix: "Scope the policy to the caller: `using (org_id in (select app.my_org_ids()))` or `auth.uid() = user_id`, with a matching `with check`. Test it with two tenants.",
    docs: ["docs/15-supabase.md"],
    example: "examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql",
  },
  "grant-to-anon": {
    severity: "high",
    title: "A table, view or function privilege is granted to anon or PUBLIC",
    why: "Grants are the layer under RLS. Granting to anon lets every visitor call it; one missing or wrong policy then exposes data.",
    fix: "Revoke it (`revoke all on ... from anon, public`), grant only what `authenticated` needs, and keep a test that anon holds no privileges.",
    docs: ["docs/15-supabase.md"],
    example: "examples/supabase/supabase/migrations/20261221000001_grants_hardening.sql",
  },
  "definer-no-search-path": {
    severity: "medium",
    title: "A SECURITY DEFINER function does not pin its search_path",
    why: "A definer function runs with its owner's rights. Without `set search_path = ''`, a caller can shadow a table or function it uses and run code as the owner.",
    fix: "Add `set search_path = ''`, schema-qualify every name inside, and revoke execute from anon and PUBLIC.",
    docs: ["docs/15-supabase.md"],
    example: "examples/supabase/supabase/migrations/20261220000001_secure_multitenant.sql",
  },
  "sql-string-interpolation": {
    severity: "high",
    title: "SQL is built from strings (template interpolation or concatenation)",
    why: "Values pasted into SQL text allow SQL injection: reading other users' rows, or dropping tables.",
    fix: "Use bound parameters (`prepare('... where id = ?1').bind(id)` in D1, `$1` placeholders, or a tagged `sql` template that parameterises).",
    docs: ["docs/asvs-mapping.md"],
    example: "examples/worker/src/api-keys.ts",
  },
  "headers-missing": {
    severity: "medium",
    title: "No Content-Security-Policy or other security headers are set",
    why: "Without a CSP, one injected script (XSS, a compromised package) can read the page and send data anywhere. Without nosniff and frame-ancestors, files and pages can be misused.",
    fix: "Set headers in one place (next.config headers() plus a nonce CSP in middleware, a Worker wrapper, or `_headers`): CSP, X-Content-Type-Options, frame-ancestors, Referrer-Policy, HSTS.",
    docs: ["docs/05-csrf-and-headers.md", "docs/16-vercel.md"],
    example: "examples/vercel/lib/security-headers.ts",
  },
  "csp-unsafe-script": {
    severity: "medium",
    title: "The CSP allows 'unsafe-inline' or 'unsafe-eval' in script-src",
    why: "It turns off the protection a CSP exists for: injected inline scripts run.",
    fix: "Use a per-request nonce (and 'strict-dynamic') instead.",
    docs: ["docs/05-csrf-and-headers.md", "docs/16-vercel.md"],
    example: "examples/vercel/lib/security-headers.ts",
  },
  "webhook-unverified": {
    severity: "high",
    title: "A webhook handler does not verify the sender's signature",
    why: "Anyone who finds the URL can post a fake 'payment succeeded' or 'user deleted' event. Comparing an HMAC with == also leaks it through timing.",
    fix: "Verify the signature on the raw body before parsing (Stripe `constructEvent`, svix `Webhook.verify`, or HMAC with a constant-time compare), reject old timestamps, and process each event id once.",
    docs: ["docs/08-webhooks.md", "docs/feature-threats/payments.md"],
    example: "examples/worker/src/webhook-verify.ts",
  },
  "route-no-auth": {
    severity: "medium",
    title: "An API route that changes data shows no authentication check",
    why: "Middleware is a gate, not the lock: each handler must check who is calling before it touches data. (Heuristic: no session, user or token check found in the file.)",
    fix: "Get the user on the server in the handler (`supabase.auth.getUser()`, your session lookup), return 401 without one, and scope every query to that user's tenant. Add a test that calls it without a session.",
    docs: ["docs/16-vercel.md", "docs/04-sessions-and-login.md"],
    example: "examples/vercel/lib/route-policy.ts",
  },
  "cookie-flags": {
    severity: "medium",
    title: "A cookie is set without HttpOnly, Secure or SameSite",
    why: "Without HttpOnly any XSS can steal the session; without Secure it can travel over plain HTTP; without SameSite it rides along on cross-site requests (CSRF).",
    fix: "Set session cookies with `HttpOnly; Secure; SameSite=Lax` (or Strict) and a `__Host-` prefix.",
    docs: ["docs/04-sessions-and-login.md"],
    example: "examples/worker/src/session.ts",
  },
  "dangerous-html": {
    severity: "medium",
    title: "Raw HTML is rendered (dangerouslySetInnerHTML or innerHTML)", // security-guard: allow dangerous-html -- rule title, not code
    why: "If any part of that HTML comes from a user, a webhook or a model, it is stored XSS.",
    fix: "Render text, not HTML. If you must render HTML, sanitise it with a maintained sanitiser (DOMPurify) and keep a strict CSP.",
    docs: ["docs/05-csrf-and-headers.md", "docs/09-ai-features.md"],
    example: "examples/vercel/lib/security-headers.ts",
  },
  "dynamic-code": {
    severity: "medium",
    title: "Strings are run as code (eval or new Function)",
    why: "Any attacker-influenced input that reaches it runs as code on your server or in your users' browsers.",
    fix: "Remove it. Parse data with JSON.parse or a schema validator; map names to functions with an object.",
    docs: ["docs/05-csrf-and-headers.md"],
    example: null,
  },
  "llm-no-max-tokens": {
    severity: "medium",
    title: "A model call has no output token limit",
    why: "Without max_tokens one request (or one prompt-injected loop) can cost far more than you expect. Bill shock is the most common AI incident for small teams.",
    fix: "Set max_tokens (max_output_tokens, maxTokens) on every call, cap the input size, and check a per-user and global budget before calling.",
    docs: ["docs/09-ai-features.md", "docs/feature-threats/ai-chat.md"],
    example: "examples/worker/src/cost-cap.ts",
  },
  "llm-no-spend-cap": {
    severity: "medium",
    title: "The app calls a model but no budget or spend cap was found",
    why: "A bot or one abusive user can run up the bill overnight. Provider dashboards alert after the money is spent.",
    fix: "Reserve the estimated cost against a daily budget per user and globally before each call; refuse when it is used up. Set a hard limit at the provider too.",
    docs: ["docs/09-ai-features.md", "docs/feature-threats/ai-chat.md"],
    example: "examples/worker/src/cost-cap.ts",
  },
  "upload-unchecked": {
    severity: "medium",
    title: "A file upload handler does not check size and type",
    why: "Huge files cost money and memory; HTML or SVG uploads served from your origin run script as your site.",
    fix: "Cap the size before reading the body, decide the type from magic bytes against an allowlist (never the browser's Content-Type), store under a random key and serve as an attachment.",
    docs: ["docs/feature-threats/file-uploads.md", "docs/19-more-attack-surfaces.md"],
    example: "examples/worker/src/upload.ts",
  },
  "auth-no-rate-limit": {
    severity: "medium",
    title: "A sign-in, sign-up or reset route has no rate limit or bot check",
    why: "Login and reset endpoints are where credential stuffing, enumeration and email bombing happen.",
    fix: "Rate-limit per IP and per account (or email), add a bot check (Turnstile) on public forms, and give the same answer whether the account exists or not.",
    docs: ["docs/07-forms-and-abuse.md", "docs/feature-threats/password-reset.md"],
    example: "examples/worker/src/rate-limit.ts",
  },
  "cors-wildcard-credentials": {
    severity: "high",
    title: "CORS allows any origin together with credentials",
    why: "Any website a signed-in user visits can call your API as that user and read the answers.",
    fix: "Allow an explicit list of your own origins; never `*` or a reflected Origin with credentials.",
    docs: ["docs/05-csrf-and-headers.md"],
    example: "examples/worker/src/headers.ts",
  },
  "no-lockfile": {
    severity: "medium",
    title: "package.json has no lockfile",
    why: "Every install can pull different (possibly compromised) versions. `npm ci` needs a lockfile.",
    fix: "Commit package-lock.json (or pnpm-lock.yaml / yarn.lock / bun.lock) and install with `npm ci` in CI.",
    docs: ["docs/12-shipping-safely.md"],
    example: "examples/vercel/package-lock.json",
  },
  "no-ci-security": {
    severity: "medium",
    title: "No CI security checks were found",
    why: "Without automated checks, a leaked key or a vulnerable dependency is found by an attacker before you.",
    fix: "Add workflows for secret scanning (gitleaks), dependency review, CodeQL and your test suites, with read-only tokens and SHA-pinned actions.",
    docs: ["docs/12-shipping-safely.md", "docs/24-security-gates.md"],
    example: ".github/workflows/security-gates.yml",
  },
  "no-security-md": {
    severity: "low",
    title: "No SECURITY.md (how to report a vulnerability)",
    why: "People who find a problem need a private way to tell you, or they post it publicly.",
    fix: "Add a SECURITY.md with a contact address and enable GitHub private vulnerability reporting.",
    docs: ["docs/13-monitoring-and-incidents.md"],
    example: "SECURITY.md",
  },
  "google-fonts": {
    severity: "medium",
    title: "Fonts are loaded from Google's servers (privacy)",
    why: "Every visitor's IP address goes to Google. A German court fined a site for this under GDPR (LG Munich, 2022).",
    fix: "Self-host the font files (or use next/font, which self-hosts at build time) and remove the third-party host from the CSP.",
    docs: ["docs/10-privacy-and-gdpr.md"],
    example: null,
  },
  "third-party-script": {
    severity: "medium",
    title: "A script is loaded from a third-party host",
    why: "The host can change the script at any time (supply chain), and every visitor's IP goes to it (privacy).",
    fix: "Self-host it from your package manager. If you must load it remotely, pin a version and add Subresource Integrity (integrity + crossorigin), and list the host in the CSP and the privacy policy.",
    docs: ["docs/10-privacy-and-gdpr.md", "docs/05-csrf-and-headers.md"],
    example: "examples/privacy-audit/audit.mjs",
  },
  "analytics-without-consent": {
    severity: "medium",
    title: "Tracking analytics load with no consent mechanism in the code",
    why: "Under GDPR and ePrivacy, non-essential cookies and tracking need consent before they load, and Global Privacy Control signals should be honoured.",
    fix: "Prefer cookieless, first-party analytics. If you keep this one, load it only after an explicit opt-in and honour Sec-GPC.",
    docs: ["docs/10-privacy-and-gdpr.md", "docs/22-advanced-techniques.md"],
    example: "examples/worker/src/gpc.ts",
  },
};

for (const [id, r] of Object.entries(RULES)) r.id = id;

// ---------- file walking ----------

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", ".turbo", ".vercel", ".wrangler", ".output",
  "dist", "build", "out", "coverage", "vendor", "__pycache__", ".venv", "venv", "target",
]);
const TEXT_EXT = new Set([
  "js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx", "vue", "svelte", "astro", "html", "htm", "css", "scss",
  "sql", "toml", "json", "jsonc", "yaml", "yml", "md", "env", "txt", "ini", "conf", "sh", "py", "rb", "go",
]);
const MAX_FILE = 1024 * 1024;

const ext = (p) => (basename(p).match(/\.([^.]+)$/)?.[1] ?? "").toLowerCase();
const isEnvName = (name) => /^\.env(\..+)?$|^\.dev\.vars(\..+)?$/.test(name);
const isEnvTemplate = (name) => /\.(example|sample|template|dist|defaults)$/i.test(name);
export const isCode = (p) => ["js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx", "vue", "svelte", "astro"].includes(ext(p));
export const isTest = (p) => /(^|\/)(test|tests|__tests__|spec|e2e|cypress|fixtures?)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p);
const isDoc = (p) => ["md", "mdx", "txt"].includes(ext(p));
const isLock = (p) => /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|npm-shrinkwrap\.json)$/.test(p);

function walk(root, excludes) {
  const files = [];
  const visit = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const abs = join(dir, e.name);
      const rel = relative(root, abs).split("\\").join("/");
      if (excludes.some((x) => rel === x || rel.startsWith(x.endsWith("/") ? x : `${x}/`))) continue;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) visit(abs);
      } else if (e.isFile()) {
        if (!(TEXT_EXT.has(ext(e.name)) || isEnvName(e.name) || e.name === "_headers" || e.name === ".gitignore")) continue;
        if (/\.min\.(js|css)$/.test(e.name)) continue;
        // Open once and stat/read the same descriptor, so the size check and the read see the same file.
        let fd;
        try {
          fd = openSync(abs, "r");
        } catch {
          continue;
        }
        try {
          if (fstatSync(fd).size > MAX_FILE) continue;
          files.push({ rel, abs, name: e.name, text: readFileSync(fd, "utf8") });
        } catch {
          continue;
        } finally {
          closeSync(fd);
        }
      }
    }
  };
  visit(root);
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

// ---------- helpers ----------

const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const lineText = (text, line) => text.split("\n")[line - 1] ?? "";

/** Redacts anything that looks like a secret value, keeping the first few characters for recognition. */
export function redact(s) {
  return String(s)
    .replace(SECRET_ANY, (m) => `${m.slice(0, Math.min(8, Math.floor(m.length / 3)))}...[redacted]`)
    .replace(/((?:SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|API_KEY|ACCESS_KEY|SERVICE_ROLE)[A-Z0-9_]*["']?\s*[:=]\s*["']?)([^\s"'`,;]{6,})/gi, (_, k, v) =>
      /^(process|env|import|os|Deno)\b|^\$\{/.test(v) ? `${k}${v}` : `${k}${v.slice(0, 3)}...[redacted]`,
    )
    .trim()
    .slice(0, 160);
}

const SECRET_PATTERNS = [
  { name: "Stripe live secret key", re: /\b[sr]k_live_[A-Za-z0-9_]{10,}/g, severity: "high" },
  { name: "Stripe test secret key", re: /\b[sr]k_test_[A-Za-z0-9_]{10,}/g, severity: "medium" },
  { name: "Stripe webhook secret", re: /\bwhsec_[A-Za-z0-9+/=_]{16,}/g, severity: "high" },
  { name: "AWS access key id", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: "high" },
  { name: "private key", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/g, severity: "high" },
  { name: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g, severity: "high" },
  { name: "Anthropic API key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, severity: "high" },
  { name: "OpenAI API key", re: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g, severity: "high" },
  { name: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, severity: "high" },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g, severity: "high" },
  { name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{16,}/g, severity: "high" },
];
const SECRET_ANY = new RegExp(SECRET_PATTERNS.map((p) => p.re.source).join("|") + "|eyJ[A-Za-z0-9_-]{10,}\\.eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{6,}", "g");

/** Returns the decoded JWT payload role, if the string is a JWT. */
export function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

const PLACEHOLDER = /^(?:x+|\.+|changeme|change-me|replace[-_]?me|todo|tbd|your[-_].*|<.*>|\$\{.*\}|placeholder|example.*|none|null|false|true|\d{1,6})$/i;

function gitInfo(root, noGit) {
  if (noGit) return null;
  let dir = root;
  while (true) {
    if (existsSync(join(dir, ".git"))) return { top: dir };
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function isIgnoredByGit(root, rel) {
  const r = spawnSync("git", ["-C", root, "check-ignore", "-q", "--", rel], { encoding: "utf8" });
  if (r.error) return null;
  return r.status === 0;
}

function gitignoreCoversEnv(text) {
  return text.split("\n").some((l) => /^\s*\/?(?:\*\*\/)?\.env(?:\*|\.\*)?\s*$/.test(l));
}

/** Splits SQL into statements with their start offset, respecting quotes, $tag$ bodies and comments. */
export function sqlStatements(text) {
  const out = [];
  let i = 0;
  let start = 0;
  let buf = "";
  const push = () => {
    const lead = buf.match(/^\s*/)[0].length;
    if (buf.trim()) out.push({ index: start + lead, text: buf.trim().replace(/;$/, "").trim() });
    buf = "";
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === "-" && text[i + 1] === "-") {
      const e = text.indexOf("\n", i);
      const stop = e < 0 ? text.length : e;
      buf += " ".repeat(stop - i);
      i = stop;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const e = text.indexOf("*/", i + 2);
      const stop = e < 0 ? text.length : e + 2;
      buf += text.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      while (j < text.length && !(text[j] === "'" && text[j + 1] !== "'")) j += text[j] === "'" ? 2 : 1;
      buf += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    const tag = ch === "$" ? text.slice(i).match(/^\$[A-Za-z_]*\$/) : null;
    if (tag) {
      const e = text.indexOf(tag[0], i + tag[0].length);
      const stop = e < 0 ? text.length : e + tag[0].length;
      buf += text.slice(i, stop);
      i = stop;
      continue;
    }
    if (ch === ";") {
      buf += ch;
      push();
      start = i + 1;
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  push();
  return out;
}

// ---------- stack detection ----------

export function detectStack(files) {
  const has = (re) => files.some((f) => re.test(f.rel));
  const pkgText = files.filter((f) => f.name === "package.json").map((f) => f.text).join("\n");
  const stack = [];
  if (has(/(^|\/)next\.config\.[cm]?[jt]s$/) || /"next"\s*:/.test(pkgText)) stack.push("Next.js");
  if (has(/(^|\/)vercel\.json$/)) stack.push("Vercel");
  if (has(/(^|\/)supabase\/(migrations\/.*\.sql|config\.toml)$/) || /@supabase\//.test(pkgText)) stack.push("Supabase");
  if (has(/(^|\/)wrangler\.(toml|jsonc?)$/) || /"wrangler"\s*:/.test(pkgText)) stack.push("Cloudflare Workers");
  if (/"express"\s*:/.test(pkgText)) stack.push("Express");
  if (has(/(^|\/)vite\.config\.[cm]?[jt]s$/)) stack.push("Vite");
  return stack;
}

// ---------- the audit ----------

/**
 * Audits a directory. Returns { root, stack, files, findings, notChecked }.
 * Options: inherit (read repo-level files from parents up to the git root), noGit, exclude (paths).
 */
export function audit(target, { inherit = false, noGit = false, exclude = [] } = {}) {
  const root = resolve(target);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`not a directory: ${target}`);
  const files = walk(root, exclude);
  const stack = detectStack(files);
  const git = gitInfo(root, noGit);
  const findings = [];
  const suppressed = [];
  const seen = new Set();
  const byRel = new Map(files.map((f) => [f.rel, f.text.split("\n")]));
  const add = (id, file, line, evidence, extra = {}) => {
    const rule = RULES[id];
    const key = `${id}|${file}|${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    // `audit: allow <rule-id> -- <reason>` on the flagged line or the line above suppresses it (reason required).
    const lines = byRel.get(file) ?? [];
    for (const l of [lines[line - 1], lines[line - 2]]) {
      const a = l?.match(/audit:\s*allow\s+([a-z0-9-]+)\s+--\s*(\S.*?)\s*(?:\*\/|-->)?\s*$/i);
      if (a && a[1] === id) {
        suppressed.push({ id, file, line, reason: a[2] });
        return;
      }
    }
    findings.push({
      id,
      severity: extra.severity ?? rule.severity,
      title: extra.title ?? rule.title,
      file,
      line,
      evidence: evidence == null ? "" : redact(evidence),
      why: rule.why,
      fix: rule.fix,
      docs: rule.docs.map((d) => PLAYBOOK + d),
      example: rule.example ? PLAYBOOK + rule.example : null,
      ...(extra.note ? { note: extra.note } : {}),
    });
  };

  const code = files.filter((f) => isCode(f.rel) && !isTest(f.rel));
  const allText = (pred) => files.filter(pred).map((f) => f.text).join("\n");

  // Ancestor folders up to the git root, for --inherit (monorepos, sub-folders).
  const ancestors = [];
  if (inherit) {
    const stop = git?.top ?? root;
    let d = root;
    while (d !== stop && dirname(d) !== d) {
      d = dirname(d);
      ancestors.push(d);
    }
  }
  const findUp = (names) => {
    for (const d of [root, ...ancestors]) for (const n of names) if (existsSync(join(d, n))) return join(d, n);
    return null;
  };

  // --- secrets: env files ---
  const gitignorePath = findUp([".gitignore"]);
  const gitignoreText = gitignorePath ? readFileSync(gitignorePath, "utf8") : "";
  for (const f of files.filter((x) => isEnvName(x.name) && !isEnvTemplate(x.name))) {
    let ignored = git ? isIgnoredByGit(root, f.rel) : null;
    if (ignored === null) ignored = gitignoreCoversEnv(gitignoreText) && dirname(f.rel) === ".";
    if (ignored) continue;
    const valuedLine = (l) => {
      const m = l.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*["']?([^"'#\s]*)/);
      return m && m[2] && !PLACEHOLDER.test(m[2]) ? m[1] : null;
    };
    const envLines = f.text.split("\n");
    let valued = envLines.findIndex((l) => /SECRET|TOKEN|PASSWORD|PRIVATE|KEY/i.test(valuedLine(l) ?? ""));
    if (valued < 0) valued = envLines.findIndex((l) => valuedLine(l));
    if (valued >= 0) add("env-file-committed", f.rel, valued + 1, lineText(f.text, valued + 1));
  }
  if (files.some((f) => f.name === "package.json" || /wrangler\.(toml|jsonc?)$/.test(f.name)) && !gitignoreCoversEnv(gitignoreText)) {
    add("gitignore-env-missing", gitignorePath ? relative(root, gitignorePath).split("\\").join("/") : ".gitignore", gitignorePath ? 1 : 0, gitignorePath ? "no .env line" : "no .gitignore file");
  }

  // --- secrets: literal values anywhere (tests too; lockfiles and docs skipped) ---
  for (const f of files.filter((x) => !isLock(x.rel) && !isDoc(x.rel) && !/^\.?gitleaks\.toml$|^\.secrets\.baseline$/.test(x.name))) {
    for (const p of SECRET_PATTERNS) {
      for (const m of f.text.matchAll(p.re)) {
        const line = lineOf(f.text, m.index);
        add("secret-literal", f.rel, line, lineText(f.text, line), { severity: p.severity, title: `A ${p.name} is written in a file` });
      }
    }
    for (const m of f.text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/g)) {
      if (jwtRole(m[0]) !== "service_role") continue;
      const line = lineOf(f.text, m.index);
      add("secret-literal", f.rel, line, lineText(f.text, line), { severity: "critical", title: "A Supabase service_role JWT is written in a file" });
    }
  }

  // --- secrets: public env prefixes ---
  const EXPOSED_ENV_RE = /\b(?:NEXT_PUBLIC|VITE|EXPO_PUBLIC|PUBLIC)_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|TOKEN|API_KEY|ACCESS_KEY)[A-Z0-9_]*/g;
  for (const f of files.filter((x) => (isCode(x.rel) || isEnvName(x.name) || ["json", "toml", "yml", "yaml"].includes(ext(x.rel))) && !isTest(x.rel) && !isLock(x.rel))) {
    for (const m of f.text.matchAll(EXPOSED_ENV_RE)) {
      const line = lineOf(f.text, m.index);
      const lt = lineText(f.text, line);
      if (/security-guard:\s*allow|refuse|reject|forbid|never|must not|throw/i.test(lt) && !isEnvName(f.name)) continue; // a guard that names the pattern
      add("public-env-secret", f.rel, line, lt);
    }
  }

  // --- secrets: service role key in client code ---
  const vite = stack.includes("Vite") && !stack.includes("Next.js");
  const isClient = (f) =>
    /^\s*["']use client["']/m.test(f.text) ||
    /(^|\/)(components|hooks|public|static)\//.test(f.rel) ||
    /(^|\/)pages\/(?!api\/)/.test(f.rel) ||
    (vite && /(^|\/)src\//.test(f.rel));
  for (const f of code.filter(isClient)) {
    const m = f.text.match(/SUPABASE_SERVICE_ROLE(?:_KEY)?|service_role|SUPABASE_SECRET_KEY/);
    if (m) add("service-role-in-client", f.rel, lineOf(f.text, m.index), lineText(f.text, lineOf(f.text, m.index)));
  }

  // --- wrangler plain secrets ---
  const SECRET_NAME = /^(?:[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY|ACCESS_KEY|_KEY|KEK)[A-Z0-9_]*)$/;
  for (const f of files.filter((x) => /(^|\/)wrangler\.(toml|jsonc?)$/.test(x.rel))) {
    f.text.split("\n").forEach((l, i) => {
      const m = ext(f.rel) === "toml" ? l.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*"([^"]+)"/) : l.match(/^\s*"([A-Z][A-Z0-9_]*)"\s*:\s*"([^"]+)"/);
      if (m && SECRET_NAME.test(m[1]) && !PLACEHOLDER.test(m[2])) add("wrangler-plain-secret", f.rel, i + 1, l);
    });
  }

  // --- Supabase migrations ---
  const migrations = files.filter((f) => /(^|\/)supabase\/(migrations|schemas)\/.*\.sql$/.test(f.rel) || (/(^|\/)supabase\/.*\.sql$/.test(f.rel) && !isTest(f.rel)));
  const sqlAll = migrations.map((f) => f.text.replace(/--.*$/gm, "")).join("\n");
  const norm = (name) => name.replace(/"/g, "").toLowerCase().replace(/^public\./, "");
  const enabled = new Set();
  const forced = new Set();
  for (const m of sqlAll.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+(enable|force|no\s+force|disable)\s+row\s+level\s+security/gi)) {
    const t = norm(m[1]);
    const verb = m[2].toLowerCase().replace(/\s+/g, " ");
    if (verb === "enable") enabled.add(t);
    if (verb === "force") forced.add(t);
    if (verb === "disable") enabled.delete(t);
    if (verb === "no force") forced.delete(t);
  }
  // Statements are replayed in migration order, so a later migration that drops a policy, revokes a
  // grant or replaces a function clears the earlier finding (you fix an applied migration with a new one).
  const tables = new Map();
  const policies = new Map();
  const anonGrants = new Map();
  const definers = new Map();
  const objName = (s) => s.trim().replace(/^(?:table|view|sequence|function|procedure|routine)\s+/i, "").replace(/\(.*$/s, "").replace(/"/g, "").toLowerCase().replace(/^public\./, "");
  const splitTop = (s) => {
    const out = [];
    let depth = 0;
    let cur = "";
    for (const ch of s) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) (out.push(cur), (cur = ""));
      else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out;
  };
  const objects = (onPart) => {
    const all = onPart.match(/all\s+(tables|sequences|functions|routines)\s+in\s+schema\s+([\w"]+)/i);
    if (all) return [`all-${all[1].toLowerCase()}:${all[2].replace(/"/g, "").toLowerCase()}`];
    return splitTop(onPart).map(objName).filter(Boolean);
  };
  for (const f of migrations) {
    for (const st of sqlStatements(f.text)) {
      const q = st.text;
      const line = lineOf(f.text, st.index);
      const first = lineText(f.text, line);
      let m;
      if ((m = q.match(/^create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i))) {
        const raw = m[1].replace(/"/g, "");
        if (/^(auth|storage|extensions|graphql|realtime|supabase_\w+|pg_\w+|cron|vault|net)\./i.test(raw)) continue;
        if (raw.includes(".") && !/^public\./i.test(raw) && !/^app\./i.test(raw)) continue; // private schemas are not exposed by default
        tables.set(norm(raw), { file: f.rel, line, raw, first });
      } else if ((m = q.match(/^drop\s+table\s+(?:if\s+exists\s+)?([\w."]+)/i))) {
        tables.delete(norm(m[1]));
      } else if ((m = q.match(/^create\s+policy\s+("?[\w ]+"?|\w+)\s+on\s+([\w."]+)/i))) {
        const open = /\b(using|with\s+check)\s*\(\s*true\s*\)/i.test(q);
        policies.set(`${m[1].replace(/"/g, "").toLowerCase()}@${norm(m[2])}`, open ? { file: f.rel, line, first: q.split("\n")[0] } : null);
      } else if ((m = q.match(/^alter\s+policy\s+("?[\w ]+"?|\w+)\s+on\s+([\w."]+)/i))) {
        const key = `${m[1].replace(/"/g, "").toLowerCase()}@${norm(m[2])}`;
        if (/\b(using|with\s+check)\s*\(/i.test(q)) policies.set(key, /\b(using|with\s+check)\s*\(\s*true\s*\)/i.test(q) ? { file: f.rel, line, first: q.split("\n")[0] } : null);
      } else if ((m = q.match(/^drop\s+policy\s+(?:if\s+exists\s+)?("?[\w ]+"?|\w+)\s+on\s+([\w."]+)/i))) {
        policies.delete(`${m[1].replace(/"/g, "").toLowerCase()}@${norm(m[2])}`);
      } else if ((m = q.match(/^grant\b([\s\S]*?)\bon\b([\s\S]*?)\bto\b([\s\S]*)$/i))) {
        if (/^\s*schema\b/i.test(m[2]) && /\busage\b/i.test(m[1]) && !/\b(all|create)\b/i.test(m[1])) continue; // schema usage is Supabase's default
        const grantees = m[3].replace(/\bwith\s+grant\s+option\b|\bgranted\s+by\b.*/gis, "").split(",").map((g) => g.trim().replace(/"/g, "").toLowerCase());
        if (grantees.some((g) => g === "anon" || g === "public")) for (const o of objects(m[2])) anonGrants.set(o, { file: f.rel, line, first: q.split("\n")[0] });
      } else if ((m = q.match(/^revoke\b[\s\S]*?\bon\b([\s\S]*?)\bfrom\b([\s\S]*)$/i))) {
        const from = m[2].split(",").map((g) => g.trim().replace(/[";]/g, "").toLowerCase().replace(/\s+(cascade|restrict)$/, ""));
        if (!from.some((g) => g === "anon" || g === "public")) continue;
        for (const o of objects(m[1])) {
          anonGrants.delete(o);
          if (o.startsWith("all-tables:")) for (const k of [...anonGrants.keys()]) if (!k.startsWith("all-")) anonGrants.delete(k);
        }
      } else if ((m = q.match(/^create\s+(?:or\s+replace\s+)?function\s+([\w."]+)/i))) {
        const name = objName(m[1]);
        if (/security\s+definer/i.test(q) && !/set\s+search_path/i.test(q)) definers.set(name, { file: f.rel, line, first });
        else definers.delete(name);
      } else if ((m = q.match(/^(?:drop\s+function\s+(?:if\s+exists\s+)?|alter\s+function\s+)([\w."]+)/i))) {
        if (/^drop/i.test(q) || /set\s+search_path/i.test(q)) definers.delete(objName(m[1]));
      }
    }
  }
  for (const [t, d] of tables) {
    if (!enabled.has(t)) add("rls-missing", d.file, d.line, d.first, { title: `Table ${d.raw} has no row level security` });
    else if (!forced.has(t)) add("rls-not-forced", d.file, d.line, d.first, { title: `Table ${d.raw} has RLS enabled but not forced` });
  }
  for (const d of policies.values()) if (d) add("policy-always-true", d.file, d.line, d.first);
  for (const d of anonGrants.values()) add("grant-to-anon", d.file, d.line, d.first);
  for (const d of definers.values()) add("definer-no-search-path", d.file, d.line, d.first);

  // --- code heuristics ---
  const AUTH_MARKER = /getUser|getSession|getServerSession|getClaims|auth\(\)|currentUser|requireUser|requireAuth|requireSession|withAuth|isAuthorized\w*|readSession|verify\w*\(|checkCsrf|cookies\(\)\.get|headers\(\)\.get\(["']authorization|[Aa]uthorization|clerk|x-api-key|verifyApiKey|session/;
  const RATE_MARKER = /rate.?limit|ratelimit|limiter|throttle|turnstile|hcaptcha|recaptcha|captcha|hit_rate_limit|slowDown/i;
  const VERIFY_MARKER = /constructEvent(?:Async)?\s*\(|new\s+Webhook\s*\(|\bwebhook\w*\.verify\s*\(|\bverify\w*\s*\(|timingSafeEqual|crypto\.subtle\.verify|validateRequest|verifySignature/i;
  const LLM_CALL = /\b(?:chat\.completions|messages|responses|completions)\.create\s*\(|\b(?:generateText|streamText|generateObject|streamObject)\s*\(|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|\bAI\.run\s*\(/g;
  const MAX_TOKENS = /max_tokens|maxTokens|max_output_tokens|max_completion_tokens|maxOutputTokens|max_new_tokens/;
  const isRouteFile = (f) => /(^|\/)app\/.*\/route\.[cm]?[jt]sx?$/.test(f.rel) || /(^|\/)pages\/api\//.test(f.rel);
  const isServerFile = (f) => isRouteFile(f) || /^\s*["']use server["']/m.test(f.text) || /\bexpress\(\)|\bRouter\(\)|export\s+default\s*\{[\s\S]*?\bfetch\s*\(|addEventListener\(\s*["']fetch|new\s+Hono\b/.test(f.text);
  const exportsMutation = (t) => /export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b|export\s+const\s+(POST|PUT|PATCH|DELETE)\b/.test(t);

  let llmSeen = null;
  for (const f of code) {
    const t = f.text;
    const at = (index) => {
      const line = lineOf(t, index);
      return [line, lineText(t, line)];
    };

    // Webhooks
    const webhookPath = /webhook/i.test(f.rel);
    const webhookRoute = t.match(/["'`](?:(?:GET|POST|PUT|PATCH|DELETE)\s+)?(?:[^"'`\s]*\/)?(?:api\/)?webhooks?(?:\/[^"'`\s]*)?["'`]/i);
    if ((webhookPath && (isRouteFile(f) || isServerFile(f))) || (webhookRoute && isServerFile(f))) {
      if (!VERIFY_MARKER.test(t)) {
        const idx = webhookRoute?.index ?? t.search(/export\s+(?:async\s+)?function\s+POST|\.post\s*\(/);
        const [line, lt] = at(Math.max(0, idx));
        const note = /createHmac|subtle\.sign/.test(t) ? "It computes an HMAC but compares it with a normal string compare (timing leak), or not at all." : undefined;
        add("webhook-unverified", f.rel, line, lt, { note });
      }
    }

    // Route without auth (Next.js route handlers and pages/api)
    if (isRouteFile(f) && !webhookPath && (exportsMutation(t) || (/(^|\/)pages\/api\//.test(f.rel) && /export\s+default/.test(t)))) {
      const authRoute = /(login|log-in|signin|sign-in|signup|sign-up|register|magic-?link|reset-password|forgot-password|password-reset|otp|callback)\b/i.test(f.rel);
      if (!AUTH_MARKER.test(t) && !/cron/i.test(f.rel) && !authRoute) {
        const idx = t.search(/export\s+(?:async\s+)?(?:function|const)\s+(POST|PUT|PATCH|DELETE)\b|export\s+default/);
        const [line, lt] = at(Math.max(0, idx));
        add("route-no-auth", f.rel, line, lt);
      }
    }
    // Express routes that change data with no auth middleware in the file
    if (/\bexpress\b/.test(t) && !AUTH_MARKER.test(t)) {
      for (const m of t.matchAll(/\b(?:app|router)\.(post|put|patch|delete)\s*\(\s*["'`]([^"'`]+)/g)) {
        if (/webhook/i.test(m[2])) continue;
        const [line, lt] = at(m.index);
        add("route-no-auth", f.rel, line, lt);
      }
    }

    // Auth routes without rate limiting (server code only)
    if (isServerFile(f) && !RATE_MARKER.test(t)) {
      const AUTH_WORD = /(login|log-in|signin|sign-in|signup|sign-up|register|magic-?link|reset-password|forgot-password|password-reset|otp)\b/i;
      if (isRouteFile(f) && AUTH_WORD.test(f.rel) && exportsMutation(t)) {
        const [line, lt] = at(Math.max(0, t.search(/export\s+(?:async\s+)?(?:function|const)\s+POST/)));
        add("auth-no-rate-limit", f.rel, line, lt);
      } else if (!isRouteFile(f)) {
        for (const m of t.matchAll(/["'`](?:POST\s+)?(?:\/[\w-]+)*\/(login|log-in|signin|sign-in|signup|sign-up|register|magic-?link|reset-password|forgot-password|password-reset|otp)["'`]/gi)) {
          const [line, lt] = at(m.index);
          add("auth-no-rate-limit", f.rel, line, lt);
        }
      }
    }

    // Cookies: literal cookie strings, and framework cookie setters
    for (const m of t.matchAll(/[`"'][^`"'\n]*=[^`"'\n]*;\s*(?:Path|Max-Age|Expires|Domain)=[^`"'\n]*[`"']/gi)) {
      const s = m[0];
      const missing = [["HttpOnly", /httponly/i], ["Secure", /;\s*secure\b/i], ["SameSite", /samesite/i]].filter(([, re]) => !re.test(s)).map(([n]) => n);
      if (missing.length && !/=;\s*/.test(s.slice(0, s.indexOf(";") + 2))) {
        const [line, lt] = at(m.index);
        add("cookie-flags", f.rel, line, lt, { note: `Missing: ${missing.join(", ")}.` });
      }
    }
    for (const m of t.matchAll(/\b(?:cookies\(\)|cookies|\.cookies|cookieStore)\.set\s*\(|\bres\.cookie\s*\(|\bsetCookie\s*\(/g)) {
      const call = t.slice(m.index, m.index + 400).split(/\)\s*;?\s*\n/)[0];
      if (/maxAge\s*:\s*0\b|expires\s*:\s*new Date\(0\)/.test(call)) continue; // clearing a cookie
      const missing = [["httpOnly", /httpOnly\s*:\s*true/i], ["secure", /secure\s*:\s*(true|process|isProd|prod)/i], ["sameSite", /sameSite\s*:/i]].filter(([, re]) => !re.test(call)).map(([n]) => n);
      if (missing.length) {
        const [line, lt] = at(m.index);
        add("cookie-flags", f.rel, line, lt, { note: `Missing: ${missing.join(", ")}.` });
      }
    }

    // Raw HTML and dynamic code
    for (const m of t.matchAll(/\bdangerously[S]etInnerHTML\s*[=:]\s*\{|\.(?:inner|outer)HTML\s*=(?!=)/g)) {
      const [line, lt] = at(m.index);
      const sanitised = /DOMPurify|sanitize|sanitise/i.test(t);
      add("dangerous-html", f.rel, line, lt, sanitised ? { severity: "low", note: "A sanitiser is used in this file; confirm it covers this value." } : {});
    }
    for (const m of t.matchAll(/(?:^|[^\w.$])eval\s*\(|\bnew\s+Function\s*\(/g)) {
      const [line, lt] = at(m.index);
      add("dynamic-code", f.rel, line, lt);
    }

    // SQL built from strings
    for (const m of t.matchAll(/\.(?:prepare|query|execute|exec|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe)\s*\(\s*(`(?:[^`\\]|\\.)*`|["'][^"'\n]*["']\s*\+)/g)) {
      const parts = m[1].startsWith("`") ? [...m[1].matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : ["concatenation"];
      // Constants (UPPER_CASE) and helper calls with only literal arguments are not user input.
      const risky = parts.filter((p) => !/^\s*(?:[A-Z][A-Z0-9_]*|[\w.]+\(\s*(?:["'][^"']*["'](?:\s*,\s*["'][^"']*["'])*\s*,?\s*)?\))\s*$/.test(p));
      if (risky.length) {
        const [line, lt] = at(m.index);
        add("sql-string-interpolation", f.rel, line, lt);
      }
    }

    // CORS
    const wild = t.match(/Access-Control-Allow-Origin["']?\s*[:,=]\s*["']?\*|\borigin\s*:\s*(?:["']\*["']|true)\b/i);
    if (wild && /Access-Control-Allow-Credentials["']?\s*[:,=]\s*["']?true|\bcredentials\s*:\s*true\b/i.test(t)) {
      const [line, lt] = at(wild.index);
      add("cors-wildcard-credentials", f.rel, line, lt);
    }

    // LLM calls
    for (const m of t.matchAll(LLM_CALL)) {
      llmSeen ??= f.rel;
      if (!MAX_TOKENS.test(t)) {
        const [line, lt] = at(m.index);
        add("llm-no-max-tokens", f.rel, line, lt);
      }
    }

    // Uploads
    const uploadish = /\bmulter\s*\(|busboy|formidable|instanceof\s+File\b|as\s+File\b|\.formData\(\)[\s\S]{0,400}\bfile\b|\bupload\b/i.test(t) && /\.formData\(\)|multer|busboy|formidable|\.put\(|\.upload\(/i.test(t);
    if (uploadish && (isServerFile(f) || /upload/i.test(f.rel))) {
      const size = /\.size\b|fileSize|maxFileSize|limits\s*:|MAX_[A-Z_]*(?:BYTES|SIZE)|content-length/i.test(t);
      const type = /\.type\b|mimetype|magic|fileTypeFrom|sniff|ALLOWED_[A-Z_]*TYPES|allowedTypes/i.test(t);
      if (!size || !type) {
        const idx = t.search(/\.formData\(\)|multer\s*\(|busboy|formidable|\.upload\(/i);
        const [line, lt] = at(Math.max(0, idx));
        add("upload-unchecked", f.rel, line, lt, { note: `Missing: ${[!size && "size limit", !type && "type check"].filter(Boolean).join(", ")}.` });
      }
    }
  }
  if (llmSeen && !/budget|spend|cost.?cap|costcap|quota|usage.?limit|daily.?limit|reserve\w*\(/i.test(code.map((f) => f.text.replace(/(^|\s)\/\/.*$/gm, "$1")).join("\n"))) {
    add("llm-no-spend-cap", llmSeen, 0, "");
  }

  // --- headers and CSP ---
  const headerText = allText((f) => (isCode(f.rel) && !isTest(f.rel)) || f.name === "_headers" || f.name === "vercel.json" || /(^|\/)wrangler\.(toml|jsonc?)$/.test(f.rel));
  const webApp = stack.some((s) => ["Next.js", "Cloudflare Workers", "Express", "Vite", "Vercel"].includes(s)) || files.some((f) => ext(f.rel) === "html" && !isTest(f.rel));
  if (webApp) {
    const csp = /Content-Security-Policy|contentSecurityPolicy|helmet\s*\(/i.test(headerText);
    const nosniff = /nosniff|helmet\s*\(/i.test(headerText);
    if (!csp || !nosniff) {
      const anchor = files.find((f) => /(^|\/)next\.config\.[cm]?[jt]s$|(^|\/)wrangler\.(toml|jsonc?)$|(^|\/)vercel\.json$/.test(f.rel)) ?? files.find((f) => f.name === "package.json");
      add("headers-missing", anchor?.rel ?? ".", anchor ? 1 : 0, "", { note: `Not found: ${[!csp && "Content-Security-Policy", !nosniff && "X-Content-Type-Options: nosniff"].filter(Boolean).join(", ")}.` });
    }
  }
  for (const f of files.filter((x) => (isCode(x.rel) || x.name === "_headers" || ["json", "toml", "html"].includes(ext(x.rel))) && !isTest(x.rel))) {
    for (const m of f.text.matchAll(/script-src(?:-elem)?[^;"`\n]*'unsafe-(?:inline|eval)'/gi)) {
      const line = lineOf(f.text, m.index);
      add("csp-unsafe-script", f.rel, line, lineText(f.text, line));
    }
  }

  // --- privacy: fonts, third-party scripts, analytics ---
  const front = files.filter((f) => (isCode(f.rel) || ["html", "htm", "css", "scss"].includes(ext(f.rel))) && !isTest(f.rel));
  for (const f of front) {
    for (const m of f.text.matchAll(/fonts\.googleapis\.com|fonts\.gstatic\.com/g)) {
      const line = lineOf(f.text, m.index);
      add("google-fonts", f.rel, line, lineText(f.text, line));
    }
    for (const m of f.text.matchAll(/<(?:script|Script)\b[^>]*\bsrc\s*=\s*\{?["'`](https?:)?\/\/([^/"'`]+)[^>]*>/g)) {
      const line = lineOf(f.text, m.index);
      const sri = /\bintegrity\s*=/.test(m[0]);
      add("third-party-script", f.rel, line, lineText(f.text, line), sri ? { severity: "low", note: "Subresource Integrity is set; the privacy point still applies." } : {});
    }
  }
  const TRACKER = /googletagmanager\.com|google-analytics\.com|\bgtag\s*\(|connect\.facebook\.net|\bfbq\s*\(|static\.hotjar\.com|\bhj\s*\(|posthog\.init|mixpanel\.init|cdn\.segment\.com|analytics\.load\s*\(|clarity\.ms|snap\.licdn\.com|tiktok\.com\/i18n\/pixel/;
  const CONSENT = /consent|cookie-?banner|cookiebot|cookieyes|klaro|onetrust|usercentrics|tarteaucitron|globalPrivacyControl|sec-gpc/i;
  if (!CONSENT.test(front.map((f) => f.text).join("\n"))) {
    for (const f of front) {
      const m = f.text.match(TRACKER);
      if (m) add("analytics-without-consent", f.rel, lineOf(f.text, m.index), lineText(f.text, lineOf(f.text, m.index)));
    }
  }

  // --- repository hygiene ---
  for (const f of files.filter((x) => x.name === "package.json" && !isTest(x.rel))) {
    const dir = dirname(join(root, f.rel));
    const dirs = [];
    for (let d = dir; ; d = dirname(d)) {
      dirs.push(d);
      if (d === root) break;
    }
    dirs.push(...ancestors);
    const locks = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock"];
    if (!dirs.some((d) => locks.some((l) => existsSync(join(d, l))))) add("no-lockfile", f.rel, 1, "");
  }
  if (files.some((f) => f.name === "package.json" || ext(f.rel) === "sql")) {
    const wfDirs = [root, ...ancestors].map((d) => join(d, ".github", "workflows")).filter((d) => existsSync(d));
    const wfText = wfDirs.flatMap((d) => readdirSync(d).filter((n) => /\.ya?ml$/.test(n)).map((n) => readFileSync(join(d, n), "utf8"))).join("\n");
    const gitlab = findUp([".gitlab-ci.yml"]);
    const ciText = wfText + (gitlab ? readFileSync(gitlab, "utf8") : "");
    if (!/codeql|gitleaks|trufflehog|dependency-review|osv-scanner|semgrep|snyk|npm audit|zizmor|scorecard|security-diff-guard/i.test(ciText)) {
      add("no-ci-security", wfDirs.length ? ".github/workflows" : ".github/workflows (missing)", 0, "", { note: ciText ? "Workflows exist but none scans for secrets, vulnerable dependencies or code issues." : "No CI workflows found." });
    }
    if (!findUp(["SECURITY.md", ".github/SECURITY.md", "docs/SECURITY.md"])) add("no-security-md", "SECURITY.md (missing)", 0, "");
  }

  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id) || a.file.localeCompare(b.file) || a.line - b.line);

  const notChecked = [
    "Platform settings (Supabase Auth, Vercel deployment protection, Cloudflare WAF, 2FA on accounts): see docs/03 and docs/21.",
    "Git history: a secret deleted from the tree is still in history. Run `gitleaks git` on the full history.",
    "Authorization logic inside handlers (whether queries are scoped to the right tenant): write cross-tenant tests (tenant-isolation-audit skill).",
    "Cloudflare Worker routes are not checked for per-route authentication (single fetch handler); review them by hand.",
    "Dependencies with known vulnerabilities: run `npm audit` or osv-scanner, and dependency review in CI.",
    "Runtime behaviour: run the app and the tests; this is a static, heuristic pass.",
  ];
  return { root, stack, files: files.length, findings, suppressed, notChecked };
}

// ---------- output ----------

const sevLabel = (s) => s.toUpperCase();
const where = (f) => (f.line ? `${f.file}:${f.line}` : f.file);
const shortUrl = (u) => u.replace(PLAYBOOK, "");

export function counts(findings) {
  return Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length]));
}

export function toMarkdown(result, { name } = {}) {
  const { findings, stack } = result;
  const c = counts(findings);
  const out = [];
  out.push(`# Security audit: ${name ?? basename(result.root)}`);
  out.push("");
  out.push(`Scanned ${result.files} files. Stack detected: ${stack.length ? stack.join(", ") : "unknown"}.`);
  out.push("Static heuristics from secure-mvp-playbook `tools/audit`. A first pass, not a proof: it can miss problems and flag safe code. Nothing was sent over the network.");
  out.push("");
  out.push("| Critical | High | Medium | Low |");
  out.push("|---|---|---|---|");
  out.push(`| ${c.critical} | ${c.high} | ${c.medium} | ${c.low} |`);
  out.push("");
  if (!findings.length) {
    out.push("No findings. That means these heuristics found nothing, not that the app is secure. See what was not checked below.");
  } else {
    out.push("## Fix in this order");
    out.push("");
    findings.forEach((f, i) => out.push(`${i + 1}. **${sevLabel(f.severity)}** \`${f.id}\` ${where(f)}: ${f.title}`));
    out.push("");
    out.push("## Findings");
    findings.forEach((f, i) => {
      out.push("");
      out.push(`### ${i + 1}. [${sevLabel(f.severity)}] ${f.id}: ${f.title}`);
      out.push("");
      out.push(`- **Where:** \`${where(f)}\``);
      if (f.evidence) out.push(`- **Evidence:** ${f.evidence.includes("`") ? `\`\` ${f.evidence} \`\`` : `\`${f.evidence}\``}`);
      if (f.note) out.push(`- **Note:** ${f.note}`);
      out.push(`- **Why it matters:** ${f.why}`);
      out.push(`- **Fix:** ${f.fix}`);
      out.push(`- **Read:** ${f.docs.map((d) => `[${shortUrl(d)}](${d})`).join(" · ")}`);
      if (f.example) out.push(`- **Copy from:** [${shortUrl(f.example)}](${f.example})`);
    });
  }
  if (result.suppressed?.length) {
    out.push("");
    out.push("## Suppressed with an `audit: allow` comment");
    out.push("");
    for (const s of result.suppressed) out.push(`- \`${s.id}\` ${s.file}:${s.line}: ${s.reason}`);
  }
  out.push("");
  out.push("## Not checked by this tool");
  out.push("");
  for (const n of result.notChecked) out.push(`- ${n}`);
  out.push("");
  out.push("Next step: fix one finding per pull request, test first. The `secure-existing-app` skill and docs/26-securing-an-existing-app.md describe the loop.");
  return out.join("\n");
}

export function toJson(result) {
  return JSON.stringify({ tool: "secure-mvp-playbook/audit", version: 1, stack: result.stack, files: result.files, counts: counts(result.findings), findings: result.findings, suppressed: result.suppressed, notChecked: result.notChecked }, null, 2);
}

export function toSarif(result) {
  const level = (s) => (s === "critical" || s === "high" ? "error" : s === "medium" ? "warning" : "note");
  const used = [...new Set(result.findings.map((f) => f.id))];
  const ruleIds = Object.keys(RULES);
  return JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "secure-mvp-audit",
              informationUri: "https://github.com/simxs05/secure-mvp-playbook/tree/main/tools/audit",
              rules: ruleIds.map((id) => ({
                id,
                name: id,
                shortDescription: { text: RULES[id].title },
                fullDescription: { text: RULES[id].why },
                help: { text: RULES[id].fix, markdown: `${RULES[id].fix}\n\nRead: ${RULES[id].docs.map((d) => PLAYBOOK + d).join(", ")}` },
                helpUri: PLAYBOOK + RULES[id].docs[0],
                defaultConfiguration: { level: level(RULES[id].severity) },
                properties: { "security-severity": { critical: "9.5", high: "8.0", medium: "5.5", low: "3.0" }[RULES[id].severity], tags: ["security"] },
              })),
            },
          },
          results: result.findings.map((f) => ({
            ruleId: f.id,
            ruleIndex: ruleIds.indexOf(f.id),
            level: level(f.severity),
            message: { text: `${f.title}.${f.note ? ` ${f.note}` : ""} Fix: ${f.fix}` },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: f.file.replace(/ \(missing\)$/, "") },
                  ...(f.line ? { region: { startLine: f.line } } : {}),
                },
              },
            ],
            properties: { severity: f.severity },
          })),
          properties: { rulesWithFindings: used },
        },
      ],
    },
    null,
    2,
  );
}

// ---------- CLI ----------

export function main(argv = process.argv.slice(2), io = { log: (s) => console.log(s), err: (s) => console.error(s) }) {
  let target = null;
  let format = "md";
  let failOn = "high";
  let inherit = false;
  let noGit = false;
  const exclude = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") format = "json";
    else if (a === "--sarif") format = "sarif";
    else if (a === "--md") format = "md";
    else if (a === "--inherit") inherit = true;
    else if (a === "--no-git") noGit = true;
    else if (a === "--exclude") exclude.push(argv[++i]);
    else if (a === "--fail-on") {
      failOn = argv[++i];
      if (![...SEVERITIES, "none"].includes(failOn)) {
        io.err(`--fail-on must be one of ${[...SEVERITIES, "none"].join(", ")}`);
        return 2;
      }
    } else if (a === "--list-rules") {
      for (const [id, r] of Object.entries(RULES)) io.log(`${id.padEnd(28)} ${r.severity.padEnd(9)} ${r.title}`);
      return 0;
    } else if (a === "--help" || a === "-h") {
      io.log("usage: node tools/audit/audit.mjs <path> [--json|--sarif] [--fail-on critical|high|medium|low|none] [--inherit] [--no-git] [--exclude <path>] [--list-rules]");
      return 0;
    } else if (a.startsWith("-")) {
      io.err(`unknown argument: ${a}`);
      return 2;
    } else if (target === null) target = a;
    else {
      io.err(`only one path, got a second: ${a}`);
      return 2;
    }
  }
  if (!target) {
    io.err("usage: node tools/audit/audit.mjs <path-to-repo> [--json|--sarif] [--fail-on high]");
    return 2;
  }
  let result;
  try {
    result = audit(target, { inherit, noGit, exclude });
  } catch (e) {
    io.err(`audit: ${e.message}`);
    return 2;
  }
  io.log(format === "json" ? toJson(result) : format === "sarif" ? toSarif(result) : toMarkdown(result));
  if (failOn === "none") return 0;
  return result.findings.some((f) => RANK[f.severity] <= RANK[failOn]) ? 1 : 0;
}

// realpath on both sides: a symlinked path (macOS /tmp, a linked checkout) must still run main().
const invokedDirectly = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && invokedDirectly()) process.exitCode = main();
