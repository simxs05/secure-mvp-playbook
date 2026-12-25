#!/usr/bin/env node
/**
 * Dependency policy as code for the npm lockfiles in this repo (docs/27-supply-chain.md).
 *
 * Offline checks (every run), per package-lock.json (lockfileVersion 2 or 3):
 *   - every installed package has an `integrity` hash, and it is sha512 (sha1 is too weak);
 *   - every `resolved` URL points at the configured registry over HTTPS (no git, no tarball URLs,
 *     no other hosts, no local files);
 *   - every package that declares an install script (`hasInstallScript`) is on the allowlist in
 *     security/dependency-policy.json, with a reason;
 *   - allowlist entries that no longer match anything are reported, so the list stays short.
 *
 * Review list (with --base <git ref>): the packages a pull request adds or changes in each lockfile,
 * compared with the same lockfile at the base ref. These are listed for a human, not failed.
 *
 * With --base, a newly added name that is one typo away from a popular package fails too (names.popular).
 *
 * Online checks (with --online, meant for CI on pull requests that touch a lockfile): asks the npm
 * registry when each added or changed version was published and fails if it is younger than
 * `minPublishAgeDays` (the window in which most hijacked or typosquatted releases are caught and
 * pulled), or if the version is deprecated and not allowlisted, or if the package name itself was first
 * registered less than `minPackageAgeDays` ago. scripts/check-package.mjs runs the same checks before an install. A reviewed young release can be
 * allowed by exact name and version in `fresh.allow`. Without --base it checks every package. A package the registry can't answer for is a failure, never a silent pass.
 *
 *   node scripts/dep-policy.mjs [--root <dir>] [--policy <path>] [--lockfile <path>]...
 *                               [--base <git ref>] [--online] [--md <path>] [--now <ISO date>]
 *
 * Default lockfiles: examples/<name>/package-lock.json. Exit code 0 when the policy holds, 1 otherwise.
 * No dependencies.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Package name for a lockfile `packages` entry: the explicit name (aliases), else the last path segment. */
export function packageName(path, entry) {
  if (entry && typeof entry.name === "string") return entry.name;
  const i = path.lastIndexOf("node_modules/");
  return i === -1 ? path : path.slice(i + "node_modules/".length);
}

/** Installed packages in a parsed lockfile: [{ path, name, version, entry }]. Skips the root and workspace links. */
export function lockPackages(lock) {
  if (!lock || typeof lock !== "object") throw new Error("not a JSON object");
  if (!lock.packages || typeof lock.packages !== "object") {
    throw new Error(`lockfileVersion ${lock.lockfileVersion ?? "?"} has no "packages" map; regenerate it with npm 7 or later`);
  }
  const out = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === "" || !entry || entry.link) continue;
    out.push({ path, name: packageName(path, entry), version: entry.version, entry });
  }
  return out;
}

function normaliseRegistry(url) {
  return url.endsWith("/") ? url : `${url}/`;
}

/** Offline policy checks for one lockfile. Returns { errors, used } where `used` is the set of allowlisted names hit. */
export function checkLockfile(lock, policy, label = "package-lock.json") {
  const errors = [];
  const used = new Set();
  const registry = normaliseRegistry(policy.registry ?? "https://registry.npmjs.org/");
  const allowScripts = new Map((policy.installScripts?.allow ?? []).map((a) => [a.name, a]));
  let pkgs;
  try {
    pkgs = lockPackages(lock);
  } catch (e) {
    return { errors: [`${label}: ${e.message}`], used, count: 0 };
  }
  for (const { path, name, version, entry } of pkgs) {
    const id = `${label}: ${name}@${version ?? "?"} (${path})`;
    // Bundled dependencies ship inside their parent's tarball, which has its own integrity hash.
    if (entry.inBundle) continue;
    if (typeof entry.resolved !== "string" || entry.resolved === "") {
      errors.push(`${id}: no "resolved" URL, so npm can't prove where it came from`);
    } else if (!entry.resolved.startsWith(registry)) {
      const kind = /^git(\+|:)|^github:|\.git(#|$)/.test(entry.resolved)
        ? "a git URL"
        : /^file:/.test(entry.resolved)
          ? "a local file"
          : /^http:/.test(entry.resolved)
            ? "plain HTTP"
            : "a non-registry URL";
      errors.push(`${id}: resolved from ${kind} (${entry.resolved}), not ${registry}`);
    }
    if (typeof entry.integrity !== "string" || entry.integrity === "") {
      errors.push(`${id}: no "integrity" hash, so a changed tarball would install without an error`);
    } else if (!entry.integrity.split(/\s+/).some((h) => h.startsWith("sha512-"))) {
      errors.push(`${id}: integrity is not sha512 (${entry.integrity.split("-")[0]}); regenerate the lockfile`);
    }
    if (entry.hasInstallScript) {
      const allowed = allowScripts.get(name);
      if (allowed) used.add(name);
      else errors.push(`${id}: runs an install script and is not in installScripts.allow; add it with a reason or drop the package`);
    }
  }
  return { errors, used, count: pkgs.length };
}

/** Checks the policy file itself: every allowlist entry needs a name and a reason. */
export function checkPolicy(policy) {
  const errors = [];
  if (!policy || typeof policy !== "object") return ["policy is not a JSON object"];
  if (policy.registry !== undefined && !/^https:\/\//.test(policy.registry)) errors.push("registry must be an https:// URL");
  if (policy.minPublishAgeDays !== undefined && !(Number.isInteger(policy.minPublishAgeDays) && policy.minPublishAgeDays >= 0)) {
    errors.push("minPublishAgeDays must be a whole number of days");
  }
  for (const list of ["installScripts", "deprecated", "fresh", "names"]) {
    for (const [i, a] of (policy[list]?.allow ?? []).entries()) {
      if (!a || typeof a.name !== "string" || !a.name) errors.push(`${list}.allow[${i}] has no name`);
      if (list === "fresh" && (!a || typeof a.version !== "string" || !a.version)) errors.push(`fresh.allow[${i}] needs an exact version`);
      if (!a || typeof a.reason !== "string" || a.reason.trim().length < 10) {
        errors.push(`${list}.allow[${i}] (${a?.name ?? "?"}) needs a reason of at least 10 characters`);
      }
    }
  }
  return errors;
}

/** Lowercase name without scope marker or separators, so react-dom, reactdom and react_dom compare equal. */
const squash = (name) => name.toLowerCase().replace(/[@/._-]/g, "");

/** True when a and b differ by exactly one insert, delete, substitution or swap of neighbours. */
export function oneEditApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** The popular package this name could be mistaken for, or null. Short names are skipped: too many real ones are one letter apart. */
export function lookalike(name, policy) {
  const popular = policy.names?.popular ?? [];
  if (popular.includes(name) || (policy.names?.allow ?? []).some((a) => a.name === name)) return null;
  const s = squash(name);
  return popular.find((p) => s === squash(p) || (Math.min(s.length, squash(p).length) >= 5 && oneEditApart(s, squash(p)))) ?? null;
}

/** Packages present in `head` but not in `base` (added), or present with a different version (changed). */
export function diffLockfiles(baseLock, headLock) {
  const key = (p) => `${p.name}@${p.version}`;
  const basePkgs = baseLock ? lockPackages(baseLock) : [];
  const baseNames = new Set(basePkgs.map((p) => p.name));
  const baseKeys = new Set(basePkgs.map(key));
  const added = new Map();
  const changed = new Map();
  for (const p of lockPackages(headLock)) {
    if (baseKeys.has(key(p))) continue;
    (baseNames.has(p.name) ? changed : added).set(key(p), p);
  }
  return { added: [...added.values()], changed: [...changed.values()] };
}

/**
 * Rebuild a string from a fixed alphabet: every character not in `alphabet` becomes `fallback`.
 * The result holds only characters taken from the constant alphabet, so it is safe to put in a
 * URL path or a report file whatever the input was.
 */
export function onlyChars(s, alphabet, fallback = "") {
  let out = "";
  for (const ch of String(s)) {
    const i = alphabet.indexOf(ch);
    out += i === -1 ? fallback : alphabet[i];
  }
  return out;
}

const NPM_NAME_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789@/._~-";
const REPORT_CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("") + "\n";

/** npm package name rule (lowercase, optional scope, URL-safe characters). */
export const NPM_NAME_RE = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;

/** URL of the full packument; scoped names keep the @ and encode the slash. */
export function packumentUrl(registry, name) {
  return `${normaliseRegistry(registry)}${name.startsWith("@") ? name.replace(/\//g, "%2f") : encodeURIComponent(name)}`;
}

/**
 * Online checks: publish age and deprecation for each { name, version }.
 * `fetchImpl` is injectable for tests. Returns a list of errors.
 */
export async function checkOnline(pkgs, policy, { fetchImpl = fetch, now = new Date(), concurrency = 8 } = {}) {
  const errors = [];
  const registry = policy.registry ?? "https://registry.npmjs.org/";
  const minDays = policy.minPublishAgeDays ?? 7;
  const minNameDays = policy.minPackageAgeDays ?? 0;
  const allowNames = new Set((policy.names?.allow ?? []).map((a) => a.name));
  const allowDeprecated = new Set((policy.deprecated?.allow ?? []).map((a) => a.name));
  // A release younger than the window that a person has reviewed: exact name@version only.
  const allowFresh = new Set((policy.fresh?.allow ?? []).map((a) => `${a.name}@${a.version}`));
  const byName = new Map();
  for (const p of pkgs) {
    if (!byName.has(p.name)) byName.set(p.name, new Set());
    byName.get(p.name).add(p.version);
  }
  const names = [...byName.keys()].sort();
  let next = 0;
  async function worker() {
    while (next < names.length) {
      const name = names[next++];
      if (name.length > 214 || !NPM_NAME_RE.test(name)) {
        errors.push(`${JSON.stringify(name)}: not a valid npm package name; not sent to the registry`);
        continue;
      }
      let doc;
      try {
        const res = await fetchImpl(packumentUrl(registry, onlyChars(name, NPM_NAME_CHARS)), { headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        doc = await res.json();
      } catch (e) {
        errors.push(`${name}: could not read registry metadata (${e.message}); unknown is not a pass`);
        continue;
      }
      // A name registered days ago is how invented package names get squatted: assistants suggest it, someone claims it.
      const nameAge = (now.getTime() - new Date(doc?.time?.created ?? NaN).getTime()) / DAY_MS;
      if (minNameDays && !allowNames.has(name) && !(nameAge >= minNameDays)) {
        errors.push(`${name}: the package itself is ${Number.isNaN(nameAge) ? "of unknown age" : `only ${nameAge.toFixed(1)} days old`}; names younger than ${minNameDays} days need a review and an entry in names.allow`);
      }
      for (const version of byName.get(name)) {
        const published = doc?.time?.[version];
        const meta = doc?.versions?.[version];
        if (!published || !meta) {
          errors.push(`${name}@${version}: not found on the registry (unpublished, or a typo in the lockfile)`);
          continue;
        }
        const ageDays = (now.getTime() - new Date(published).getTime()) / DAY_MS;
        if (ageDays < minDays && !allowFresh.has(`${name}@${version}`)) {
          errors.push(`${name}@${version}: published ${ageDays.toFixed(1)} days ago (${published}); wait until it is ${minDays} days old or review the release by hand`);
        }
        if (meta.deprecated && !allowDeprecated.has(name)) {
          errors.push(`${name}@${version}: deprecated: ${String(meta.deprecated).slice(0, 200)}`);
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, names.length) }, worker));
  return errors.sort();
}

/** Default lockfiles: examples/<name>/package-lock.json that exist. */
export function defaultLockfiles(root) {
  const dir = join(root, "examples");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "package-lock.json")))
    .map((d) => join("examples", d.name, "package-lock.json"))
    .sort();
}

/** The lockfile at a git ref, or null when it doesn't exist there. */
function lockAtRef(root, ref, relPath) {
  try {
    const text = execFileSync("git", ["show", `${ref}:${relPath.split("\\").join("/")}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseArgs(argv) {
  const opts = { root: process.cwd(), policy: null, lockfiles: [], base: null, online: false, md: null, now: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--root") opts.root = resolve(val());
    else if (a === "--policy") opts.policy = val();
    else if (a === "--lockfile") opts.lockfiles.push(val());
    else if (a === "--base") opts.base = val();
    else if (a === "--online") opts.online = true;
    else if (a === "--md") opts.md = val();
    else if (a === "--now") opts.now = new Date(val());
    else throw new Error(`unknown argument ${a}`);
  }
  return opts;
}

export async function main(argv = process.argv.slice(2), { fetchImpl = fetch, log = console.log, error = console.error } = {}) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    error(`dep-policy: ${e.message}`);
    return 2;
  }
  const policyPath = resolve(opts.root, opts.policy ?? "security/dependency-policy.json");
  let policy;
  try {
    policy = JSON.parse(readFileSync(policyPath, "utf8"));
  } catch (e) {
    error(`dep-policy: cannot read ${policyPath}: ${e.message}`);
    return 1;
  }
  const errors = checkPolicy(policy).map((e) => `${relative(opts.root, policyPath)}: ${e}`);
  const warnings = [];
  const lockfiles = opts.lockfiles.length ? opts.lockfiles : defaultLockfiles(opts.root);
  if (!lockfiles.length) errors.push("no lockfiles found");
  const used = new Set();
  const review = [];
  const toCheckOnline = [];
  let total = 0;
  for (const rel of lockfiles) {
    const abs = resolve(opts.root, rel);
    const label = relative(opts.root, abs);
    let lock;
    try {
      lock = JSON.parse(readFileSync(abs, "utf8"));
    } catch (e) {
      errors.push(`${label}: cannot read: ${e.message}`);
      continue;
    }
    const r = checkLockfile(lock, policy, label);
    errors.push(...r.errors);
    r.used.forEach((n) => used.add(n));
    total += r.count;
    if (opts.base) {
      let d;
      try {
        d = diffLockfiles(lockAtRef(opts.root, opts.base, label), lock);
      } catch (e) {
        errors.push(`${label}: cannot diff against ${opts.base}: ${e.message}`);
        continue;
      }
      review.push({ label, ...d });
      for (const name of new Set(d.added.map((p) => p.name))) {
        const like = lookalike(name, policy);
        if (like) errors.push(`${label}: ${name} looks like ${like}; if it is really the package you want, add it to names.allow with a reason`);
      }
      toCheckOnline.push(...d.added, ...d.changed);
    } else {
      try {
        toCheckOnline.push(...lockPackages(lock));
      } catch {
        /* already reported by checkLockfile */
      }
    }
  }
  // Only meaningful when every lockfile was read.
  for (const a of opts.lockfiles.length ? [] : (policy.installScripts?.allow ?? [])) {
    if (!used.has(a.name)) warnings.push(`installScripts.allow has "${a.name}", which no lockfile needs any more; remove it`);
  }
  if (opts.online) {
    const online = await checkOnline(toCheckOnline, policy, { fetchImpl, now: opts.now ?? new Date() });
    errors.push(...online);
  }

  const md = [];
  md.push("## Dependency policy", "");
  md.push(`${lockfiles.length} lockfile(s), ${total} packages, offline checks${opts.online ? ` + registry checks on ${new Set(toCheckOnline.map((p) => p.name)).size} package(s)` : ""}.`, "");
  if (opts.base) {
    const n = review.reduce((s, r) => s + r.added.length + r.changed.length, 0);
    md.push(`### New or changed packages since \`${opts.base}\` (${n}): review each one`, "");
    if (!n) md.push("None.", "");
    for (const r of review) {
      if (!r.added.length && !r.changed.length) continue;
      md.push(`**${r.label}**`, "");
      for (const p of r.added) md.push(`- added \`${p.name}@${p.version}\`${p.entry.hasInstallScript ? " (install script)" : ""}${p.entry.dev ? "" : " (production)"}`);
      for (const p of r.changed) md.push(`- changed \`${p.name}\` to \`${p.version}\`${p.entry.hasInstallScript ? " (install script)" : ""}`);
      md.push("");
    }
  }
  if (errors.length) {
    md.push(`### ${errors.length} problem(s)`, "", ...errors.map((e) => `- ${e}`), "");
  }
  if (warnings.length) md.push("### Warnings", "", ...warnings.map((w) => `- ${w}`), "");
  if (opts.md) {
    // The report is Markdown built above, written only inside the repo root or the runner/OS temp dir.
    const root = resolve(opts.root);
    const out = resolve(root, opts.md);
    const dirs = [root, process.env.RUNNER_TEMP, tmpdir()].filter(Boolean).map((d) => resolve(d));
    const inside = (d) => {
      const rel = relative(d, out);
      return rel && !rel.startsWith("..") && !isAbsolute(rel);
    };
    if (!out.endsWith(".md") || !dirs.some(inside)) throw new Error(`--md must be a .md file inside the repo or temp dir: ${opts.md}`);
    writeFileSync(out, onlyChars(md.join("\n"), REPORT_CHARS, "?"));
  }

  for (const w of warnings) log(`dep-policy: warning: ${w}`);
  if (opts.base) {
    for (const r of review) {
      for (const p of r.added) log(`dep-policy: review: ${r.label}: added ${p.name}@${p.version}`);
      for (const p of r.changed) log(`dep-policy: review: ${r.label}: changed ${p.name} to ${p.version}`);
    }
  }
  if (errors.length) {
    error(`dep-policy: ${errors.length} problem(s)`);
    for (const e of errors) error(`  - ${e}`);
    return 1;
  }
  log(`dep-policy: OK, ${lockfiles.length} lockfile(s), ${total} packages: integrity, registry and install-script policy hold${opts.online ? ", registry age and deprecation checks pass" : ""}.`);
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

if (isMainModule()) {
  main().then((code) => {
    process.exitCode = code;
  });
}
