#!/usr/bin/env node
/**
 * Look before you install: checks npm packages BEFORE they reach your machine (docs/27-supply-chain.md).
 *
 *   node scripts/check-package.mjs <name>[@version] [...more]     # no version means the "latest" tag
 *
 * AI assistants sometimes suggest package names that do not exist, and attackers register those names
 * ("slopsquatting"). scripts/dep-policy.mjs guards the lockfile in CI, but by then someone has already run
 * `npm install` on a laptop. This runs first. It refuses a package that:
 *   - does not exist, or whose version does not exist;
 *   - is one typo away from a popular package (names.popular in security/dependency-policy.json);
 *   - was first registered less than minPackageAgeDays ago, or whose version is younger than minPublishAgeDays;
 *   - has fewer than minWeeklyDownloads downloads a week;
 *   - is deprecated.
 * An install script is reported as a note: CI installs with --ignore-scripts. "Could not check" is a failure.
 * It sends the package names to registry.npmjs.org and api.npmjs.org, as npm install would, so don't use it for
 * private package names. Exit code: 0 every package passed, 1 at least one refused, 2 usage error.
 * Passing means none of these signals fired, not that the code is safe. No dependencies.
 */
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkOnline, lookalike, NPM_NAME_RE, onlyChars, packumentUrl } from "./dep-policy.mjs";

// Fixed on purpose: a changed policy file must not be able to send these requests to another host.
const REGISTRY = "https://registry.npmjs.org/";
const URL_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789@/._~-";

/** "name", "name@1.2.3", "@scope/name@1.2.3" -> { name, version } (version null means latest). */
export function parseSpec(spec) {
  const at = spec.indexOf("@", 1);
  return at === -1 ? { name: spec, version: null } : { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

/** Returns { name, version, errors, notes }. `fetchImpl` and `now` are injectable for tests. */
export async function checkPackage(spec, policy, { fetchImpl = fetch, now = new Date() } = {}) {
  let { name, version } = parseSpec(spec);
  const errors = [];
  const notes = [];
  const done = () => ({ name, version, errors, notes });
  if (name.length > 214 || !NPM_NAME_RE.test(name)) return errors.push("not a valid npm package name"), done();
  const like = lookalike(name, policy);
  if (like) errors.push(`looks like ${like}: is that the one you meant?`);

  const safeName = onlyChars(name, URL_CHARS);
  let doc;
  try {
    const res = await fetchImpl(packumentUrl(REGISTRY, safeName), { headers: { accept: "application/json" } });
    if (res.status === 404) return errors.push("does not exist on the registry. If an assistant suggested it, it made the name up"), done();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    doc = await res.json();
  } catch (e) {
    return errors.push(`could not read the registry (${e.message}); unknown is not a pass`), done();
  }
  version ??= doc["dist-tags"]?.latest ?? null;
  if (!version) return errors.push("has no latest version"), done();
  // Same rules as CI, answered from the document already fetched.
  const cached = async () => ({ ok: true, status: 200, json: async () => doc });
  errors.push(...(await checkOnline([{ name, version }], policy, { fetchImpl: cached, now })));
  if (doc.versions?.[version]?.hasInstallScript || ["preinstall", "install", "postinstall"].some((s) => doc.versions?.[version]?.scripts?.[s])) {
    notes.push("runs a script on install: read it, and install with --ignore-scripts");
  }

  const min = policy.minWeeklyDownloads ?? 0;
  if (min && !(policy.names?.allow ?? []).some((a) => a.name === name)) {
    try {
      const res = await fetchImpl(`https://api.npmjs.org/downloads/point/last-week/${safeName}`, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { downloads } = await res.json();
      if (typeof downloads !== "number") throw new Error("no download count");
      if (downloads < min) errors.push(`only ${downloads} downloads last week (the policy asks for ${min}); review it and add it to names.allow if it is fine`);
      else notes.push(`${downloads.toLocaleString("en-US")} downloads last week`);
    } catch (e) {
      errors.push(`could not read the download count (${e.message}); unknown is not a pass`);
    }
  }
  return done();
}

export async function main(argv = process.argv.slice(2), { fetchImpl = fetch, log = console.log, error = console.error, now = new Date() } = {}) {
  if (!argv.length || argv.some((a) => a.startsWith("-"))) {
    error("usage: node scripts/check-package.mjs <name>[@version] [...more]");
    return 2;
  }
  const policy = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "security", "dependency-policy.json"), "utf8"));
  const results = await Promise.all([...new Set(argv)].map((spec) => checkPackage(spec, policy, { fetchImpl, now })));
  for (const r of results) {
    log(`${r.errors.length ? "REFUSED" : "ok     "} ${r.name}${r.version ? `@${r.version}` : ""}`);
    for (const e of r.errors) log(`          - ${e}`);
    for (const n of r.notes) log(`          note: ${n}`);
  }
  return results.some((r) => r.errors.length) ? 1 : 0;
}

/** True when this file is the script Node was started with (real paths on both sides, see dep-policy.mjs). */
function isMainModule() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) process.exitCode = await main();
