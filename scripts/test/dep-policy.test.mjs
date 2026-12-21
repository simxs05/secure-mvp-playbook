import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  checkLockfile,
  checkOnline,
  checkPolicy,
  diffLockfiles,
  lockPackages,
  main,
  packageName,
  packumentUrl,
} from "../dep-policy.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "dep-policy");
const load = (f) => JSON.parse(readFileSync(join(FIX, f), "utf8"));
const policy = load("policy.json");
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A fake registry: { name: { version: { published, deprecated } } }. */
function fakeFetch(db, calls = []) {
  return async (url) => {
    calls.push(url);
    const name = decodeURIComponent(url.slice("https://registry.npmjs.org/".length));
    if (name === "network-down") throw new Error("ECONNRESET");
    const pkg = db[name];
    if (!pkg) return { ok: false, status: 404, json: async () => ({}) };
    const time = {};
    const versions = {};
    for (const [v, m] of Object.entries(pkg)) {
      time[v] = m.published;
      versions[v] = { name, version: v, ...(m.deprecated ? { deprecated: m.deprecated } : {}) };
    }
    return { ok: true, status: 200, json: async () => ({ name, time, versions }) };
  };
}

describe("lockfile parsing", () => {
  test("names come from the path, or from the entry for aliases", () => {
    assert.equal(packageName("node_modules/a/node_modules/@s/b", {}), "@s/b");
    assert.equal(packageName("node_modules/alias", { name: "real-name" }), "real-name");
  });

  test("skips the root package and workspace links", () => {
    const names = lockPackages(load("clean-lock.json")).map((p) => p.name);
    assert.deepEqual(names, ["left-pad", "esbuild", "@scope/pkg", "bundled"]);
  });

  test("rejects a lockfileVersion 1 file, which has no packages map", () => {
    const r = checkLockfile(load("v1-lock.json"), policy, "v1");
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /lockfileVersion 1 has no "packages" map/);
  });
});

describe("offline policy", () => {
  test("a clean lockfile with an allowlisted install script passes", () => {
    const r = checkLockfile(load("clean-lock.json"), policy, "clean");
    assert.deepEqual(r.errors, []);
    assert.deepEqual([...r.used], ["esbuild"]);
  });

  test("flags missing integrity, non-registry sources, weak hashes and unlisted install scripts", () => {
    const { errors } = checkLockfile(load("bad-lock.json"), policy, "bad");
    const has = (re) => assert.ok(errors.some((e) => re.test(e)), `expected an error matching ${re}\n${errors.join("\n")}`);
    has(/no-integrity@1\.0\.0.*no "integrity" hash/);
    has(/from-git@1\.0\.0.*resolved from a git URL/);
    has(/from-tarball@1\.0\.0.*resolved from a non-registry URL \(https:\/\/evil\.example\.com/);
    has(/plain-http@1\.0\.0.*resolved from plain HTTP/);
    has(/weak-hash@1\.0\.0.*integrity is not sha512 \(sha1\)/);
    has(/postinstaller@6\.6\.6.*runs an install script and is not in installScripts\.allow/);
    has(/local-file@1\.0\.0.*resolved from a local file/);
    has(/nowhere@1\.0\.0.*no "resolved" URL/);
    assert.equal(errors.length, 8);
  });

  test("a different configured registry makes the public registry a failure", () => {
    const { errors } = checkLockfile(load("clean-lock.json"), { ...policy, registry: "https://npm.internal.example/" }, "c");
    assert.equal(errors.filter((e) => /non-registry URL/.test(e)).length, 3);
  });

  test("the policy file needs reasons and sane values", () => {
    assert.deepEqual(checkPolicy(policy), []);
    const errs = checkPolicy({
      registry: "http://registry.npmjs.org/",
      minPublishAgeDays: -1,
      installScripts: { allow: [{ name: "x" }, { reason: "a long enough reason" }] },
    });
    assert.equal(errs.length, 4);
    assert.ok(errs.some((e) => /https:\/\//.test(e)));
    assert.ok(errs.some((e) => /minPublishAgeDays/.test(e)));
    assert.ok(errs.some((e) => /\(x\) needs a reason/.test(e)));
    assert.ok(errs.some((e) => /allow\[1\] has no name/.test(e)));
  });
});

describe("pull request review list", () => {
  test("lists added and changed packages, not unchanged ones", () => {
    const base = load("clean-lock.json");
    const head = structuredClone(base);
    head.packages["node_modules/left-pad"].version = "1.4.0";
    head.packages["node_modules/brand-new"] = {
      version: "0.0.1",
      resolved: "https://registry.npmjs.org/brand-new/-/brand-new-0.0.1.tgz",
      integrity: "sha512-ZZZZ",
    };
    const d = diffLockfiles(base, head);
    assert.deepEqual(d.added.map((p) => `${p.name}@${p.version}`), ["brand-new@0.0.1"]);
    assert.deepEqual(d.changed.map((p) => `${p.name}@${p.version}`), ["left-pad@1.4.0"]);
  });

  test("a lockfile that did not exist at the base lists everything as added", () => {
    const d = diffLockfiles(null, load("clean-lock.json"));
    assert.equal(d.added.length, 4);
    assert.equal(d.changed.length, 0);
  });
});

describe("online checks", () => {
  const now = new Date("2026-12-22T00:00:00Z");

  test("scoped names keep the @ and encode the slash", () => {
    assert.equal(packumentUrl("https://registry.npmjs.org", "@scope/pkg"), "https://registry.npmjs.org/@scope%2fpkg");
    assert.equal(packumentUrl("https://registry.npmjs.org/", "left-pad"), "https://registry.npmjs.org/left-pad");
  });

  test("fails a version younger than the minimum age, passes an older one", async () => {
    const db = {
      fresh: { "1.0.1": { published: "2026-12-20T00:00:00Z" } },
      settled: { "2.0.0": { published: "2026-11-01T00:00:00Z" } },
    };
    const errors = await checkOnline(
      [
        { name: "fresh", version: "1.0.1" },
        { name: "settled", version: "2.0.0" },
      ],
      policy,
      { fetchImpl: fakeFetch(db), now },
    );
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^fresh@1\.0\.1: published 2\.0 days ago/);
  });

  test("a reviewed young release passes only at the exact allowlisted version", async () => {
    const db = { fresh: { "1.0.1": { published: "2026-12-20T00:00:00Z" }, "1.0.2": { published: "2026-12-21T00:00:00Z" } } };
    const withFresh = { ...policy, fresh: { allow: [{ name: "fresh", version: "1.0.1", reason: "changelog and diff reviewed" }] } };
    const errors = await checkOnline(
      [
        { name: "fresh", version: "1.0.1" },
        { name: "fresh", version: "1.0.2" },
      ],
      withFresh,
      { fetchImpl: fakeFetch(db), now },
    );
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^fresh@1\.0\.2: published/);
    assert.deepEqual(checkPolicy({ fresh: { allow: [{ name: "fresh", reason: "reviewed by hand today" }] } }), ["fresh.allow[0] needs an exact version"]);
  });

  test("fails a deprecated version unless allowlisted", async () => {
    const db = {
      gone: { "1.0.0": { published: "2020-01-01T00:00:00Z", deprecated: "use something else" } },
      "old-but-fine": { "3.0.0": { published: "2020-01-01T00:00:00Z", deprecated: "superseded" } },
    };
    const errors = await checkOnline(
      [
        { name: "gone", version: "1.0.0" },
        { name: "old-but-fine", version: "3.0.0" },
      ],
      policy,
      { fetchImpl: fakeFetch(db), now },
    );
    assert.deepEqual(errors, ["gone@1.0.0: deprecated: use something else"]);
  });

  test("an unknown package, version or network error is a failure, not a pass", async () => {
    const db = { known: { "1.0.0": { published: "2020-01-01T00:00:00Z" } } };
    const errors = await checkOnline(
      [
        { name: "typo-squat-404", version: "1.0.0" },
        { name: "known", version: "9.9.9" },
        { name: "network-down", version: "1.0.0" },
      ],
      policy,
      { fetchImpl: fakeFetch(db), now },
    );
    assert.equal(errors.length, 3);
    assert.ok(errors.some((e) => /typo-squat-404: could not read registry metadata \(HTTP 404\)/.test(e)));
    assert.ok(errors.some((e) => /known@9\.9\.9: not found on the registry/.test(e)));
    assert.ok(errors.some((e) => /network-down: could not read registry metadata \(ECONNRESET\)/.test(e)));
  });

  test("fetches each package name once", async () => {
    const calls = [];
    const db = { multi: { "1.0.0": { published: "2020-01-01T00:00:00Z" }, "2.0.0": { published: "2020-01-01T00:00:00Z" } } };
    await checkOnline(
      [
        { name: "multi", version: "1.0.0" },
        { name: "multi", version: "2.0.0" },
      ],
      policy,
      { fetchImpl: fakeFetch(db, calls), now },
    );
    assert.equal(calls.length, 1);
  });
});

describe("command line", () => {
  /** A throwaway repo with examples/a and the fixture policy, committed once. */
  function repo() {
    const root = mkdtempSync(join(tmpdir(), "dep-policy-"));
    tmp.push(root);
    mkdirSync(join(root, "examples", "a"), { recursive: true });
    mkdirSync(join(root, "security"));
    cpSync(join(FIX, "clean-lock.json"), join(root, "examples", "a", "package-lock.json"));
    cpSync(join(FIX, "policy.json"), join(root, "security", "dependency-policy.json"));
    const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
    git("init", "-q");
    git("add", "-A");
    git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "-m", "base");
    return root;
  }
  const capture = () => {
    const out = [];
    return { out, log: (m) => out.push(m), error: (m) => out.push(m) };
  };

  test("passes the default lockfiles and warns about an unused allowlist entry", async () => {
    const root = repo();
    const c = capture();
    assert.equal(await main(["--root", root], c), 0);
    assert.ok(c.out.some((l) => /warning: installScripts\.allow has "unused-thing"/.test(l)));
    assert.ok(c.out.some((l) => /OK, 1 lockfile\(s\), 4 packages/.test(l)));
  });

  test("with --base lists what a change adds, and --online checks only those", async () => {
    const root = repo();
    const lockPath = join(root, "examples", "a", "package-lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    lock.packages["node_modules/brand-new"] = {
      version: "0.0.1",
      resolved: "https://registry.npmjs.org/brand-new/-/brand-new-0.0.1.tgz",
      integrity: "sha512-ZZZZ",
    };
    writeFileSync(lockPath, JSON.stringify(lock));
    const c = capture();
    const calls = [];
    const db = { "brand-new": { "0.0.1": { published: "2026-12-21T00:00:00Z" } } };
    const code = await main(["--root", root, "--base", "HEAD", "--online", "--now", "2026-12-22T00:00:00Z", "--md", "out.md"], {
      ...c,
      fetchImpl: fakeFetch(db, calls),
    });
    assert.equal(code, 1);
    assert.deepEqual(calls, ["https://registry.npmjs.org/brand-new"]);
    assert.ok(c.out.some((l) => /review: examples\/a\/package-lock\.json: added brand-new@0\.0\.1/.test(l)));
    assert.ok(c.out.some((l) => /brand-new@0\.0\.1: published 1\.0 days ago/.test(l)));
    const md = readFileSync(join(root, "out.md"), "utf8");
    assert.match(md, /added `brand-new@0\.0\.1` \(production\)/);
    assert.match(md, /### 1 problem\(s\)/);
  });

  test("fails on a bad lockfile and on unknown arguments", async () => {
    const root = repo();
    cpSync(join(FIX, "bad-lock.json"), join(root, "examples", "a", "package-lock.json"));
    const c = capture();
    assert.equal(await main(["--root", root], c), 1);
    assert.ok(c.out.some((l) => /8 problem\(s\)/.test(l)));
    assert.equal(await main(["--nope"], capture()), 2);
  });

  test("the repo's own lockfiles meet the repo's own policy", async () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const c = capture();
    assert.equal(await main(["--root", root], c), 0, c.out.join("\n"));
  });
});
