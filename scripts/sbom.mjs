#!/usr/bin/env node
/**
 * Writes CycloneDX JSON SBOMs (software bills of materials) for the code in this repo
 * (docs/27-supply-chain.md):
 *
 *   - one per npm example (examples/<name>/package-lock.json), made by npm's own `npm sbom`
 *     (npm 9.5 or later; GitHub's runners ship npm 10). It reads the lockfile only
 *     (--package-lock-only), so it needs no `npm ci` and runs no package code. The example's
 *     package.json has no version, which `npm sbom` requires, so the files are copied to a temp
 *     directory and given the version you pass;
 *   - one for the Python tool in tools/asvs-mapping. Its code uses only the standard library; its one
 *     third-party package is the fuzzer, pinned by hash in requirements-fuzz.txt. A 30-line generator
 *     for that one file is easier to audit than installing a 30-package SBOM tool, so this script
 *     writes that SBOM itself and refuses any requirement that isn't pinned with `==` and a hash.
 *
 *   node scripts/sbom.mjs [--out <dir>] [--version <x.y.z>] [--root <dir>]
 *
 * Output: <out>/<example>.cdx.json, <out>/asvs-mapping.cdx.json and <out>/SHA256SUMS.
 * Default out dir: sbom/ (git-ignored). No dependencies beyond npm itself.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Parses a pip requirements file in hash-checking mode. Every requirement must be `name==version`
 * with at least one `--hash=sha256:...`. Returns [{ name, version, hashes }].
 */
export function parseRequirements(text) {
  const logical = text
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n/)
    .map((l) => l.replace(/(^|\s)#.*$/, "").trim())
    .filter(Boolean);
  return logical.map((line) => {
    if (line.startsWith("-")) throw new Error(`unsupported pip option line: ${line}`);
    const m = line.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*==\s*([^\s;]+)(.*)$/);
    if (!m) throw new Error(`requirement is not pinned with ==: ${line}`);
    const hashes = [...m[3].matchAll(/--hash[=\s]sha256:([0-9a-f]{64})\b/g)].map((h) => h[1]);
    if (!hashes.length) throw new Error(`requirement ${m[1]}==${m[2]} has no --hash=sha256:...`);
    return { name: m[1], version: m[2], hashes };
  });
}

/** PEP 503 normalised name, as used in pkg:pypi purls. */
export function normalisePyName(name) {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

/** A CycloneDX 1.5 BOM for a Python tool whose only third-party packages are in `requirements`. */
export function pythonSbom({ name, version, requirements, requirementsFile, timestamp = new Date().toISOString(), serial = randomUUID() }) {
  const purl = (r) => `pkg:pypi/${normalisePyName(r.name)}@${r.version}`;
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: `urn:uuid:${serial}`,
    version: 1,
    metadata: {
      timestamp,
      lifecycles: [{ phase: "pre-build" }],
      tools: { components: [{ type: "application", name: "secure-mvp-playbook/scripts/sbom.mjs", version }] },
      component: {
        "bom-ref": `${name}@${version}`,
        type: "application",
        name,
        version,
        description: "Python standard library only at runtime; the packages below are used for fuzzing.",
      },
    },
    components: requirements.map((r) => ({
      "bom-ref": purl(r),
      type: "library",
      name: r.name,
      version: r.version,
      scope: "optional",
      purl: purl(r),
      hashes: r.hashes.map((h) => ({ alg: "SHA-256", content: h })),
      properties: [{ name: "secure-mvp:requirements-file", value: requirementsFile }],
    })),
    dependencies: [{ ref: `${name}@${version}`, dependsOn: requirements.map(purl) }],
  };
}

/** Runs `npm sbom` on a copy of an example's package.json and lockfile. Returns the parsed BOM. */
export function npmSbom(exampleDir, { name, version, npm = process.platform === "win32" ? "npm.cmd" : "npm" }) {
  const tmp = mkdtempSync(join(tmpdir(), "sbom-"));
  const work = join(tmp, name); // npm names the root component after the directory
  try {
    mkdirSync(work);
    const pkg = JSON.parse(readFileSync(join(exampleDir, "package.json"), "utf8"));
    const lock = JSON.parse(readFileSync(join(exampleDir, "package-lock.json"), "utf8"));
    pkg.version = version;
    lock.version = version;
    if (lock.packages?.[""]) lock.packages[""].version = version;
    writeFileSync(join(work, "package.json"), JSON.stringify(pkg, null, 2));
    writeFileSync(join(work, "package-lock.json"), JSON.stringify(lock, null, 2));
    const out = execFileSync(npm, ["sbom", "--sbom-format", "cyclonedx", "--sbom-type", "application", "--package-lock-only"], {
      cwd: work,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    });
    const bom = JSON.parse(out);
    if (bom.bomFormat !== "CycloneDX" || !Array.isArray(bom.components)) throw new Error(`npm sbom did not return a CycloneDX BOM for ${name}`);
    return bom;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function parseArgs(argv) {
  const opts = { root: process.cwd(), out: "sbom", version: "0.0.0" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--root") opts.root = resolve(val());
    else if (a === "--out") opts.out = val();
    else if (a === "--version") opts.version = val().replace(/^v/, "");
    else throw new Error(`unknown argument ${a}`);
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(opts.version)) throw new Error(`--version must look like 1.2.3, got ${opts.version}`);
  return opts;
}

export function main(argv = process.argv.slice(2), { log = console.log, error = console.error, npmImpl = npmSbom } = {}) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    error(`sbom: ${e.message}`);
    return 2;
  }
  const out = resolve(opts.root, opts.out);
  mkdirSync(out, { recursive: true });
  const written = [];
  try {
    const examples = join(opts.root, "examples");
    for (const d of existsSync(examples) ? readdirSync(examples, { withFileTypes: true }) : []) {
      if (!d.isDirectory() || !existsSync(join(examples, d.name, "package-lock.json"))) continue;
      const bom = npmImpl(join(examples, d.name), { name: d.name, version: opts.version });
      const file = `${d.name}.cdx.json`;
      writeFileSync(join(out, file), `${JSON.stringify(bom, null, 2)}\n`);
      written.push([file, bom.components.length]);
    }
    const reqFile = join(opts.root, "tools", "asvs-mapping", "requirements-fuzz.txt");
    if (existsSync(reqFile)) {
      const bom = pythonSbom({
        name: "asvs-mapping",
        version: opts.version,
        requirements: parseRequirements(readFileSync(reqFile, "utf8")),
        requirementsFile: "tools/asvs-mapping/requirements-fuzz.txt",
      });
      writeFileSync(join(out, "asvs-mapping.cdx.json"), `${JSON.stringify(bom, null, 2)}\n`);
      written.push(["asvs-mapping.cdx.json", bom.components.length]);
    }
  } catch (e) {
    error(`sbom: ${e.message}`);
    return 1;
  }
  if (!written.length) {
    error("sbom: nothing to describe (no examples/*/package-lock.json, no tools/asvs-mapping/requirements-fuzz.txt)");
    return 1;
  }
  const sums = written.map(([f]) => `${sha256File(join(out, f))}  ${f}`).join("\n");
  writeFileSync(join(out, "SHA256SUMS"), `${sums}\n`);
  for (const [f, n] of written) log(`sbom: ${opts.out}/${f} (${n} components)`);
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
