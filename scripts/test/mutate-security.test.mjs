import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { applyMutant, countOccurrences, DEFAULT_MUTANTS, loadMutants, main, runMutation, shardMutants, summarize, validateMutants } from "../mutate-security.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const SCRIPT = join(ROOT, "scripts", "mutate-security.mjs");
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));
const scratch = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  tmp.push(d);
  return d;
};

const SRC = "export const check = 'GOOD';\n// harmless comment\n";
/** A tiny project whose "test suite" fails when src/a.js contains BAD, and sleeps when it contains SLOW. */
function fakeProject() {
  const dir = scratch("mutate-proj-");
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "a.js"), SRC);
  writeFileSync(
    join(dir, "check.mjs"),
    `import { readFileSync } from "node:fs";
const s = readFileSync("src/a.js", "utf8");
if (s.includes("SLOW")) setTimeout(() => {}, 30000);
else process.exit(s.includes("BAD") ? 1 : 0);
`,
  );
  return dir;
}
const mutant = (id, search, replace) => ({ id, file: "src/a.js", search, replace, why: "test mutant that changes the checked value" });
const KILLED = mutant("killed-one", "'GOOD'", "'BAD'");
const SURVIVOR = mutant("survivor", "// harmless comment", "// changed comment");
const command = [process.execPath, "check.mjs"];
const capture = async (fn) => {
  const out = [];
  const [log, err] = [console.log, console.error];
  console.log = (m) => out.push(String(m));
  console.error = (m) => out.push(String(m));
  try {
    return { code: await fn(), out: out.join("\n") };
  } finally {
    console.log = log;
    console.error = err;
  }
};

describe("applyMutant", () => {
  test("replaces the search string exactly once", () => {
    assert.equal(applyMutant("a == b", { id: "m", file: "f", search: "==", replace: "!=" }), "a != b");
    assert.equal(countOccurrences("aaaa", "aa"), 2);
  });
  test("an unmatched search string is an error, so a mutant cannot silently rot", () => {
    assert.throws(() => applyMutant("a == b", { id: "m", file: "f", search: "===", replace: "!==" }), /found 0 times/);
  });
  test("an ambiguous search string is an error", () => {
    assert.throws(() => applyMutant("x; x;", { id: "m", file: "f", search: "x;", replace: "" }), /found 2 times/);
  });
});

describe("validateMutants", () => {
  test("rejects missing fields, duplicate ids, no-op mutants, missing files and paths outside the project", () => {
    const dir = fakeProject();
    const errors = validateMutants(
      [
        { id: "no-why", file: "src/a.js", search: "'GOOD'", replace: "'BAD'" },
        KILLED,
        KILLED,
        mutant("noop", "'GOOD'", "'GOOD'"),
        { ...mutant("missing", "x", "y"), file: "src/nope.js" },
        { ...mutant("escape", "x", "y"), file: "../outside.js" },
        mutant("unmatched", "'MISSING'", "'BAD'"),
      ],
      dir,
    );
    const has = (re) => assert.ok(errors.some((e) => re.test(e)), `expected ${re} in:\n${errors.join("\n")}`);
    has(/no-why: field "why"/);
    has(/killed-one: duplicate id/);
    has(/noop: replacement is identical/);
    has(/missing: file "src\/nope.js" does not exist/);
    has(/escape: file "..\/outside.js" is outside the project/);
    has(/unmatched: search string found 0 times/);
  });

  test("the real mutant list matches the Worker sources (every search string occurs exactly once)", () => {
    const { project, mutants } = loadMutants(DEFAULT_MUTANTS);
    assert.deepEqual(validateMutants(mutants, join(ROOT, project)), []);
    assert.ok(mutants.length >= 40, "the curated list should not shrink silently");
  });
});

describe("runMutation", () => {
  test("reports killed and surviving mutants and never touches the source tree", async () => {
    const dir = fakeProject();
    const tmpRoot = scratch("mutate-tmp-");
    const { results } = await runMutation({ projectDir: dir, mutants: [KILLED, SURVIVOR], command, tmpRoot });
    assert.deepEqual(results.map((r) => [r.id, r.status]), [
      ["killed-one", "killed"],
      ["survivor", "survived"],
    ]);
    assert.equal(readFileSync(join(dir, "src", "a.js"), "utf8"), SRC);
    assert.deepEqual(readdirSync(tmpRoot), [], "the temporary copy is removed");
    assert.deepEqual(summarize(results), { total: 2, killed: 1, timeout: 0, survived: 1, survivors: ["survivor"], rate: 50 });
  });

  test("restores the copy between mutants, so one mutant does not leak into the next", async () => {
    const dir = fakeProject();
    // If the first mutant were not undone, the second would find no 'GOOD' to replace and the run would throw.
    const second = mutant("second", "'GOOD'", "'ALSO_BAD_VALUE'");
    const { results } = await runMutation({ projectDir: dir, mutants: [KILLED, second], command, tmpRoot: scratch("mutate-tmp-") });
    assert.deepEqual(results.map((r) => r.status), ["killed", "killed"]);
  });

  test("a failing baseline stops the run before any mutant, and still cleans up", async () => {
    const dir = fakeProject();
    writeFileSync(join(dir, "src", "a.js"), "export const check = 'BAD';\n");
    const tmpRoot = scratch("mutate-tmp-");
    await assert.rejects(runMutation({ projectDir: dir, mutants: [mutant("m", "'BAD'", "'GOOD'")], command, tmpRoot }), /baseline failed/);
    assert.deepEqual(readdirSync(tmpRoot), []);
  });

  test("a timeout counts as detected and is reported separately", async () => {
    const dir = fakeProject();
    const { results } = await runMutation({ projectDir: dir, mutants: [mutant("hang", "'GOOD'", "'SLOW'")], command, tmpRoot: scratch("mutate-tmp-"), timeoutMs: 1500 });
    assert.equal(results[0].status, "timeout");
    assert.equal(summarize(results).rate, 100);
  });

  test("an interrupted run (SIGTERM mid-mutant) removes the temporary copy and leaves the source untouched", async () => {
    const dir = fakeProject();
    const tmpRoot = scratch("mutate-tmp-");
    const list = join(scratch("mutate-list-"), "mutants.json");
    writeFileSync(list, JSON.stringify({ mutants: [mutant("hang", "'GOOD'", "'SLOW'")] }));
    const child = spawn(process.execPath, [SCRIPT, "--mutants", list, "--project", dir, "--command", JSON.stringify(command), "--tmp-root", tmpRoot], { stdio: "ignore" });
    const exited = new Promise((done) => child.on("exit", (code, signal) => done({ code, signal })));
    const mutatedCopy = () =>
      readdirSync(tmpRoot).some((w) => {
        const f = join(tmpRoot, w, "project", "src", "a.js");
        return existsSync(f) && readFileSync(f, "utf8").includes("SLOW");
      });
    const deadline = Date.now() + 15000;
    while (!mutatedCopy()) {
      assert.ok(Date.now() < deadline, "the mutant was never applied to the copy");
      await new Promise((r) => setTimeout(r, 50));
    }
    child.kill("SIGTERM");
    const { code } = await exited;
    assert.equal(code, 143);
    assert.deepEqual(readdirSync(tmpRoot), [], "the temporary copy is removed on SIGTERM");
    assert.equal(readFileSync(join(dir, "src", "a.js"), "utf8"), SRC);
  });
});

describe("CLI", () => {
  test("exits 1 when a mutant survives, 0 when all are killed, 2 on an invalid list or unknown id", async () => {
    const dir = fakeProject();
    const listDir = scratch("mutate-list-");
    const write = (name, mutants) => {
      const f = join(listDir, name);
      writeFileSync(f, JSON.stringify({ mutants }));
      return f;
    };
    const base = ["--project", dir, "--command", JSON.stringify(command), "--tmp-root", scratch("mutate-tmp-")];
    const survive = await capture(() => main(["--mutants", write("s.json", [KILLED, SURVIVOR]), ...base]));
    assert.equal(survive.code, 1);
    assert.match(survive.out, /1 mutant\(s\) survived: survivor/);
    assert.equal((await capture(() => main(["--mutants", write("k.json", [KILLED]), ...base]))).code, 0);
    const rotten = await capture(() => main(["--mutants", write("r.json", [mutant("rot", "'GONE'", "'BAD'")]), ...base]));
    assert.equal(rotten.code, 2);
    assert.match(rotten.out, /rot: search string found 0 times/);
    assert.equal((await capture(() => main(["--mutants", write("k2.json", [KILLED]), "--only", "nope", ...base]))).code, 2);
    assert.equal((await capture(() => main(["--mutants", write("k3.json", [KILLED]), "--check", ...base]))).code, 0);
  });

  test("a list can bring its own test command", async () => {
    const dir = fakeProject();
    const file = join(dir, "list.json");
    const mutants = [{ id: "bad", file: "src/a.js", search: "GOOD", replace: "BAD", why: "the check is replaced" }];
    writeFileSync(file, JSON.stringify({ command: [process.execPath, "check.mjs"], mutants }));
    assert.equal(await main(["--mutants", file, "--project", dir]), 0); // no node_modules: only the command can run
  });

  test("shards cover every mutant exactly once and a bad shard is refused, never an empty pass", async () => {
    const { mutants } = loadMutants();
    const ids = [1, 2, 3, 4].flatMap((i) => shardMutants(mutants, `${i}/4`).map((m) => m.id));
    assert.deepEqual(ids.sort(), mutants.map((m) => m.id).sort());
    for (const bad of ["0/4", "5/4", "x", "", "1/0", "1/9999"]) assert.throws(() => shardMutants(mutants, bad), /--shard/);
    assert.equal(await main(["--check", "--shard", "5/4"]), 2);
  });
});
