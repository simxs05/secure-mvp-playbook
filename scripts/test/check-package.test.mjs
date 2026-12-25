import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkOnline, checkPolicy, lookalike, oneEditApart } from "../dep-policy.mjs";
import { checkPackage, main, parseSpec } from "../check-package.mjs";

const real = JSON.parse(readFileSync(new URL("../../security/dependency-policy.json", import.meta.url), "utf8"));
const policy = { registry: "https://registry.npmjs.org/", minPublishAgeDays: 7, minPackageAgeDays: 30, minWeeklyDownloads: 1000, names: { popular: ["express", "react-dom", "lodash", "zod"], allow: [] } };
const now = new Date("2026-12-25T00:00:00Z");

/** Fake registry and download API. pkg: { created, published, downloads, meta }. */
const net = (pkgs) => async (url) => {
  const u = new URL(url);
  const name = decodeURIComponent(u.pathname.replace("/downloads/point/last-week/", "").replace(/^\//, ""));
  const p = pkgs[name];
  if (p === "down") throw new Error("ECONNRESET");
  if (!p) return { ok: false, status: 404, json: async () => ({}) };
  if (u.hostname === "api.npmjs.org") return p.downloads === undefined ? { ok: false, status: 500 } : { ok: true, status: 200, json: async () => ({ downloads: p.downloads }) };
  return { ok: true, status: 200, json: async () => ({ "dist-tags": { latest: "1.0.0" }, time: { created: p.created, "1.0.0": p.published ?? p.created }, versions: { "1.0.0": p.meta ?? {} } }) };
};
const good = { created: "2020-01-01T00:00:00Z", downloads: 50_000 };
const check = (spec, pkgs, pol = policy) => checkPackage(spec, pol, { fetchImpl: net(pkgs), now });

describe("package names", () => {
  test("one edit apart: insert, delete, substitute, swap, and nothing else", () => {
    for (const [a, b] of [["expres", "express"], ["expresss", "express"], ["exprass", "express"], ["exrpess", "express"], ["xpress", "express"]]) assert.ok(oneEditApart(a, b), a);
    for (const [a, b] of [["express", "express"], ["exp", "express"], ["exprsse2", "express"], ["fastify", "express"]]) assert.ok(!oneEditApart(a, b), a);
  });

  test("lookalikes are caught through separators and typos; popular, short and reviewed names are not", () => {
    assert.equal(lookalike("reactdom", policy), "react-dom");
    assert.equal(lookalike("react_dom", policy), "react-dom");
    assert.equal(lookalike("lodahs", policy), "lodash");
    for (const n of ["express", "zed", "left-pad"]) assert.equal(lookalike(n, policy), null, n);
    assert.equal(lookalike("lodahs", { names: { ...policy.names, allow: [{ name: "lodahs", reason: "reviewed by hand" }] } }), null);
  });

  test("no popular name in the shipped policy is reported as a lookalike of another", () => {
    assert.deepEqual(checkPolicy(real), []);
    for (const n of real.names.popular) assert.equal(lookalike(n, real), null, n);
  });

  test("specs with scopes and versions", () => {
    assert.deepEqual(parseSpec("@a/b@1.2.3"), { name: "@a/b", version: "1.2.3" });
    assert.deepEqual(parseSpec("@a/b"), { name: "@a/b", version: null });
    assert.deepEqual(parseSpec("a@2"), { name: "a", version: "2" });
  });
});

describe("check before install", () => {
  test("a settled, used package passes", async () => {
    assert.deepEqual((await check("good-lib", { "good-lib": good })).errors, []);
  });

  test("an invented name is refused", async () => {
    assert.match((await check("supabase-rls-helper-pro", {})).errors.join(), /does not exist/);
  });

  test("a newly registered name is refused, even when its version is past the release window", async () => {
    const pkg = { ...good, created: "2026-12-10T00:00:00Z" };
    assert.match((await check("new-lib", { "new-lib": pkg })).errors.join(), /only 15\.0 days old/);
    const ci = await checkOnline([{ name: "new-lib", version: "1.0.0" }], policy, { fetchImpl: net({ "new-lib": pkg }), now });
    assert.equal(ci.length, 1); // the lockfile check in CI applies the same rule
  });

  test("a typo of a popular package is refused although it exists and is old", async () => {
    assert.match((await check("expresss", { expresss: good })).errors.join(), /looks like express/);
  });

  test("few downloads, an unknown version and a bad name are refused", async () => {
    assert.match((await check("quiet-lib", { "quiet-lib": { ...good, downloads: 12 } })).errors.join(), /only 12 downloads/);
    assert.match((await check("good-lib@9.9.9", { "good-lib": good })).errors.join(), /9\.9\.9: not found/);
    assert.match((await check("../../etc", {})).errors.join(), /not a valid/);
  });

  test("a registry or download API that can't answer is a refusal, not a pass", async () => {
    assert.match((await check("x-lib", { "x-lib": "down" })).errors.join(), /unknown is not a pass/);
    assert.match((await check("x-lib", { "x-lib": { ...good, downloads: undefined } })).errors.join(), /unknown is not a pass/);
  });

  test("an install script is noted, and exit codes are 0, 1 and 2", async () => {
    const pkgs = { "good-lib": { ...good, meta: { scripts: { postinstall: "node x.js" } } } };
    assert.match((await check("good-lib", pkgs)).notes.join(), /runs a script on install/);
    const io = { fetchImpl: net(pkgs), now, log: () => {}, error: () => {} };
    assert.deepEqual([await main(["good-lib"], io), await main(["good-lib", "nope-lib"], io), await main([], io), await main(["--help"], io)], [0, 1, 2, 2]);
  });
});
