#!/usr/bin/env node
/**
 * Fails the build if a secret ended up in the browser bundle (chapter 16).
 *
 *   next build && node scripts/check-client-bundle.mjs            # scans .next/static
 *   node scripts/check-client-bundle.mjs out public               # or any files and folders
 *
 * Everything under .next/static is downloadable by anyone. The NEXT_PUBLIC_ name check in lib/env.ts catches
 * the obvious mistake; this catches the rest: a server module imported into a client component, a secret
 * hard-coded "for now", a key pasted into a JSON fixture. It looks for:
 *   - Supabase service-role JWTs (it decodes every JWT and checks the role claim; anon keys are fine)
 *   - Supabase secret keys (sb_secret_), Stripe secret and restricted keys, webhook signing secrets (whsec_)
 *   - private keys, AWS access keys and secret keys, GitHub and Slack tokens
 *   - generic NAME_SECRET=value / NAME_PASSWORD=value / NAME_PRIVATE_KEY=value assignments
 * Exit codes: 0 clean, 1 secret found (each hit printed as file:line, value masked), 2 nothing to scan.
 * No dependencies, so it runs anywhere Node runs.
 */
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const TEXT_EXT = /\.(m?js|cjs|jsx?|tsx?|map|json|html?|txt|css|svg|xml|webmanifest|env|rsc)$/i;

function jwtRole(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(payload, "base64").toString("utf8"))?.role ?? null;
  } catch {
    return null;
  }
}

/** [name, regex, optional check on the match]. Every regex is global. */
const RULES = [
  ["Supabase service-role JWT", /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, (m) => jwtRole(m) === "service_role"],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{16,}/g],
  ["Stripe secret or restricted key", /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g],
  ["Webhook signing secret", /\bwhsec_[A-Za-z0-9+/=_-]{16,}/g],
  ["Private key", /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/g],
  ["AWS access key ID", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["AWS secret access key", /aws_?secret_?access_?key["']?\s*[:=]\s*["']?[A-Za-z0-9/+=]{40}/gi],
  ["GitHub token", /\b(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{50,}/g],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/g],
  [
    "Secret-looking assignment",
    /\b[A-Z][A-Z0-9_]*(?:SECRET|PASSWORD|PRIVATE_KEY|SERVICE_ROLE_KEY)\s*=\s*["'`]?([^\s"'`,;)]{8,})/g,
    (_m, value) => !/^(?:process\.env|import\.meta|undefined|null|void)/.test(value),
  ],
];

function mask(s) {
  return s.length <= 12 ? "****" : `${s.slice(0, 8)}…(${s.length} chars)`;
}

/** Returns every hit in one text, with 1-based line numbers. Pure, for tests. */
export function scanText(text) {
  const hits = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const [name, re, check] of RULES) {
      re.lastIndex = 0;
      for (const m of line.matchAll(re)) {
        if (check && !check(m[0], m[1])) continue;
        hits.push({ line: i + 1, rule: name, excerpt: mask(m[0]) });
      }
    }
  });
  return hits;
}

function* files(path) {
  const st = statSync(path);
  if (st.isFile()) {
    yield path;
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    yield* files(join(path, entry.name));
  }
}

/** Scans files and folders. Returns { scanned, hits: [{ file, line, rule, excerpt }] }. */
export function scanPaths(paths) {
  let scanned = 0;
  const hits = [];
  for (const root of paths) {
    for (const file of files(root)) {
      // Open once and size-check the same descriptor we read, so the file can't change between check and read.
      const fd = openSync(file, "r");
      let buf;
      try {
        const st = fstatSync(fd);
        if (st.size > MAX_FILE_BYTES || !(TEXT_EXT.test(file) || st.size < 512 * 1024)) continue;
        buf = readFileSync(fd);
      } finally {
        closeSync(fd);
      }
      if (buf.includes(0)) continue; // binary
      scanned++;
      for (const h of scanText(buf.toString("utf8"))) hits.push({ file, ...h });
    }
  }
  return { scanned, hits };
}

function main(argv) {
  const paths = argv.length ? argv : [".next/static"];
  const missing = paths.filter((p) => {
    try {
      statSync(p);
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length) {
    console.error(`check-client-bundle: nothing to scan at ${missing.join(", ")} (run \`next build\` first)`);
    return 2;
  }
  const { scanned, hits } = scanPaths(paths);
  if (scanned === 0) {
    console.error("check-client-bundle: no text files found to scan");
    return 2;
  }
  for (const h of hits) console.error(`${relative(process.cwd(), h.file)}:${h.line}: ${h.rule} (${h.excerpt})`);
  if (hits.length) {
    console.error(`check-client-bundle: ${hits.length} secret(s) in client files. Remove them and rotate every one: it was public.`);
    return 1;
  }
  console.log(`check-client-bundle: ${scanned} file(s) scanned, no secrets found`);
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

if (isMainModule()) process.exit(main(process.argv.slice(2)));
