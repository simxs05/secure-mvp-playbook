import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { main, normalisePyName, parseArgs, parseRequirements, pythonSbom, sha256File } from "../sbom.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const HASH = "ec5e11f21a4c197fe91f7aea2b2de88e623c73a21fc07b105ac6329a1588457b";
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("requirements parsing", () => {
  test("reads a hash-pinned requirement split over lines, with comments", () => {
    const reqs = parseRequirements(`# fuzzing only\natheris==3.1.0 \\\n    --hash=sha256:${HASH}  # pinned\n\n`);
    assert.deepEqual(reqs, [{ name: "atheris", version: "3.1.0", hashes: [HASH] }]);
  });

  test("the repo's own requirements file parses", () => {
    const reqs = parseRequirements(readFileSync(join(ROOT, "tools", "asvs-mapping", "requirements-fuzz.txt"), "utf8"));
    assert.ok(reqs.length >= 1);
    for (const r of reqs) assert.ok(r.hashes.length >= 1, `${r.name} has a hash`);
  });

  test("refuses unpinned, unhashed and option lines", () => {
    assert.throws(() => parseRequirements("atheris>=3.0"), /not pinned with ==/);
    assert.throws(() => parseRequirements("atheris==3.1.0"), /has no --hash/);
    assert.throws(() => parseRequirements("--index-url https://example.com/simple"), /unsupported pip option/);
    assert.throws(() => parseRequirements(`atheris==3.1.0 --hash=md5:${"a".repeat(32)}`), /has no --hash/);
  });

  test("normalises names the way pkg:pypi purls expect", () => {
    assert.equal(normalisePyName("Zope.Interface_x"), "zope-interface-x");
  });
});

describe("python SBOM", () => {
  const bom = pythonSbom({
    name: "asvs-mapping",
    version: "1.2.3",
    requirements: [{ name: "atheris", version: "3.1.0", hashes: [HASH] }],
    requirementsFile: "tools/asvs-mapping/requirements-fuzz.txt",
    timestamp: "2026-01-01T00:00:00.000Z",
    serial: "00000000-0000-4000-8000-000000000000",
  });

  test("is a CycloneDX 1.5 BOM with the tool as the described component", () => {
    assert.equal(bom.bomFormat, "CycloneDX");
    assert.equal(bom.specVersion, "1.5");
    assert.match(bom.serialNumber, /^urn:uuid:[0-9a-f-]{36}$/);
    assert.equal(bom.metadata.component.type, "application");
    assert.equal(bom.metadata.component.version, "1.2.3");
  });

  test("lists each requirement with purl, SHA-256 hash and optional scope", () => {
    assert.deepEqual(bom.components[0].purl, "pkg:pypi/atheris@3.1.0");
    assert.deepEqual(bom.components[0].hashes, [{ alg: "SHA-256", content: HASH }]);
    assert.equal(bom.components[0].scope, "optional");
    assert.deepEqual(bom.dependencies, [{ ref: "asvs-mapping@1.2.3", dependsOn: ["pkg:pypi/atheris@3.1.0"] }]);
  });
});

describe("command line", () => {
  test("validates --version", () => {
    assert.equal(parseArgs(["--version", "v2.0.1"]).version, "2.0.1");
    assert.throws(() => parseArgs(["--version", "main"]), /must look like 1\.2\.3/);
  });

  test("writes one SBOM per example plus the Python tool, and a checksum file", () => {
    const root = mkdtempSync(join(tmpdir(), "sbom-"));
    tmp.push(root);
    for (const ex of ["alpha", "beta"]) {
      mkdirSync(join(root, "examples", ex), { recursive: true });
      writeFileSync(join(root, "examples", ex, "package.json"), "{}");
      writeFileSync(join(root, "examples", ex, "package-lock.json"), "{}");
    }
    mkdirSync(join(root, "examples", "no-lockfile"));
    mkdirSync(join(root, "tools", "asvs-mapping"), { recursive: true });
    writeFileSync(join(root, "tools", "asvs-mapping", "requirements-fuzz.txt"), `atheris==3.1.0 --hash=sha256:${HASH}\n`);
    const seen = [];
    const fakeNpm = (dir, { name, version }) => {
      seen.push([name, version]);
      return { bomFormat: "CycloneDX", specVersion: "1.5", components: [{ name: "x" }] };
    };
    const out = [];
    const code = main(["--root", root, "--out", "o", "--version", "1.0.0"], { log: (m) => out.push(m), error: (m) => out.push(m), npmImpl: fakeNpm });
    assert.equal(code, 0, out.join("\n"));
    assert.deepEqual(seen.sort(), [["alpha", "1.0.0"], ["beta", "1.0.0"]]);
    const sums = readFileSync(join(root, "o", "SHA256SUMS"), "utf8").trim().split("\n");
    assert.equal(sums.length, 3);
    for (const line of sums) {
      const [hash, file] = line.split(/\s+/);
      assert.equal(sha256File(join(root, "o", file)), hash);
    }
    assert.equal(JSON.parse(readFileSync(join(root, "o", "asvs-mapping.cdx.json"), "utf8")).components[0].name, "atheris");
  });

  test("fails when there is nothing to describe", () => {
    const root = mkdtempSync(join(tmpdir(), "sbom-empty-"));
    tmp.push(root);
    assert.equal(main(["--root", root], { log() {}, error() {} }), 1);
  });
});
