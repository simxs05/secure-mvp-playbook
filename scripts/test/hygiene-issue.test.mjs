import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildBody, collect, daysSince, main, parseArgs, parseOperations, TITLE, upsertIssue } from "../hygiene-issue.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NOW = new Date("2027-01-01T08:00:00Z");
const DIGEST = `sha256:${"a".repeat(64)}`;
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

const OPS = `# Operations

## 1. Key and secret inventory

### Worker ([\`src/env.ts\`](x))

| Name | Where it lives | Who can read it | Rotate | How |
|---|---|---|---|---|
| \`WEBHOOK_SECRET\` | Worker secret | The Worker | 6 months | [runbook](#3) |
| \`APP_ORIGIN\` | vars | Everyone | | |

### Outside the example env

| Name | Where it lives | Rotate | How |
|---|---|---|---|
| Cloudflare API tokens | CI | 90 days | Scoped |
| \`PUBLIC_URL\` | env | Not a secret | |

## 2. Routine checks

### Monthly

- [ ] Read open Dependabot PRs ([chapter 12](12.md)).
- [ ] Alert test.

### Quarterly

- [ ] Access review.
`;

const full = () => ({
  operations: parseOperations(OPS),
  scorecard: {
    score: 7.6,
    date: "2026-12-30T00:00:00Z",
    checks: [
      { name: "Pinned-Dependencies", score: 10, reason: "all pinned" },
      { name: "Code-Review", score: 0, reason: "Found 0/25 approved changesets" },
      { name: "Fuzzing", score: 7, reason: "fuzzer detected" },
      { name: "Packaging", score: -1, reason: "not applicable" },
    ],
  },
  audits: [
    { example: "worker", vulnerabilities: { info: 0, low: 1, moderate: 2, high: 1, critical: 1, total: 5 } },
    { example: "vercel", vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } },
    { example: "privacy-audit", error: "npm audit gave no report" },
  ],
  dependabot: [{ number: 15, title: "Bump wrangler from 4.1 to 4.2", url: "u", createdAt: "2026-12-22T08:00:00Z" }],
  zap: { tag: "stable", digest: DIGEST, pinnedSince: "2026-10-03T00:00:00Z", current: `sha256:${"b".repeat(64)}` },
  atheris: { version: "3.1.0", pinnedSince: "2026-12-01T00:00:00Z", latest: "3.2.0", latestDate: "2026-12-20T00:00:00Z" },
});

describe("reading docs/operations.md", () => {
  test("takes the Monthly items and the inventory rows that have a rotation interval", () => {
    const ops = parseOperations(OPS);
    assert.deepEqual(ops.monthly, ["Read open Dependabot PRs (chapter 12).", "Alert test."]);
    assert.deepEqual(ops.inventory, [
      { name: "WEBHOOK_SECRET", rotate: "6 months", group: "Worker (`src/env.ts`)" },
      { name: "Cloudflare API tokens", rotate: "90 days", group: "Outside the example env" },
    ]);
  });

  test("the repo's own operations page yields a monthly list and an inventory", () => {
    const ops = parseOperations(readFileSync(join(ROOT, "docs", "operations.md"), "utf8"));
    assert.ok(ops.monthly.length >= 3, "monthly items");
    assert.ok(ops.inventory.some((r) => r.name === "WEBHOOK_SECRET"), "WEBHOOK_SECRET in the inventory");
    assert.ok(ops.inventory.every((r) => r.rotate && !/^not a secret/i.test(r.rotate)));
  });
});

describe("issue body", () => {
  test("shows findings that need action in bold, with the numbers", () => {
    const body = buildBody(full(), { now: NOW, repo: "o/r" });
    assert.match(body, /Monthly security hygiene for \*\*2027-01\*\*/);
    assert.match(body, /\*\*OpenSSF Scorecard: 7\.6\/10\*\*/);
    assert.match(body, /Code-Review: 0\/10/);
    assert.match(body, /Fuzzing: 7\/10/);
    assert.doesNotMatch(body, /Pinned-Dependencies/, "checks at 10 are not listed");
    assert.doesNotMatch(body, /Packaging/, "checks that don't apply (-1) are not listed");
    assert.ok(body.indexOf("Code-Review") < body.indexOf("Fuzzing"), "lowest score first");
    assert.match(body, /npm audit `worker`: \*\*1 critical, 1 high\*\*, 2 moderate, 1 low: fix or record why not/);
    assert.match(body, /npm audit `vercel`: no known vulnerabilities/);
    assert.match(body, /Open Dependabot pull requests: \*\*1\*\*/);
    assert.match(body, /#15 Bump wrangler from 4\.1 to 4\.2 \(10 days old\)/);
    assert.match(body, /pinned 90 days ago; \*\*`stable` has moved/);
    assert.match(body, /\*\*PyPI has 3\.2\.0\*\* \(2026-12-20\)/);
    assert.match(body, /- \[ \] Alert test\./);
    assert.match(body, /- \[ \] `WEBHOOK_SECRET`: 6 months/);
    assert.match(body, /older than \*\*90 days\*\*/);
    assert.match(body, /https:\/\/github\.com\/o\/r\/blob\/main\/docs\/operations\.md#2-routine-checks/);
  });

  test("a failed lookup is shown as unknown, never dropped", () => {
    const body = buildBody(
      { operations: { error: "docs/operations.md not found" }, scorecard: { error: "HTTP 503" }, audits: [], dependabot: { error: "gh failed" }, zap: { error: "no pin" }, atheris: { error: "no pin" } },
      { now: NOW },
    );
    for (const re of [/Scorecard: unknown \(HTTP 503\)/, /npm audit: unknown/, /Dependabot pull requests: unknown \(gh failed\)/, /ZAP image digest: unknown \(no pin\)/, /atheris pin: unknown \(no pin\)/, /unknown \(docs\/operations\.md not found\)/]) {
      assert.match(body, re);
    }
  });

  test("an up-to-date pin and a clean repo say so", () => {
    const d = full();
    d.zap.current = d.zap.digest;
    d.atheris.latest = "3.1.0";
    const body = buildBody(d, { now: NOW, maxAgeDays: 30 });
    assert.match(body, /`stable` still points at it/);
    assert.match(body, /3\.1\.0\*\* by hash for 31 days; the latest release/);
    assert.match(body, /older than \*\*30 days\*\*/);
  });

  test("text from outside sources can't inject HTML", () => {
    const d = full();
    d.dependabot[0].title = "<img src=x onerror=alert(1)>";
    assert.doesNotMatch(buildBody(d, { now: NOW }), /<img/);
  });

  test("days are counted down to whole days, unknown dates stay null", () => {
    assert.equal(daysSince("2026-12-31T09:00:00Z", NOW), 0);
    assert.equal(daysSince(null, NOW), null);
    assert.equal(daysSince("not a date", NOW), null);
  });
});

describe("collecting", () => {
  function repo() {
    const root = mkdtempSync(join(tmpdir(), "hygiene-"));
    tmp.push(root);
    mkdirSync(join(root, "docs"));
    writeFileSync(join(root, "docs", "operations.md"), OPS);
    mkdirSync(join(root, "examples", "app"), { recursive: true });
    writeFileSync(join(root, "examples", "app", "package-lock.json"), "{}");
    mkdirSync(join(root, ".github", "workflows"), { recursive: true });
    writeFileSync(join(root, ".github", "workflows", "dast.yml"), `docker_name: ghcr.io/zaproxy/zaproxy:stable@${DIGEST}\n`);
    mkdirSync(join(root, "tools", "asvs-mapping"), { recursive: true });
    writeFileSync(join(root, "tools", "asvs-mapping", "requirements-fuzz.txt"), "atheris==3.1.0 \\\n  --hash=sha256:00\n");
    return root;
  }

  test("reads audit JSON even when npm audit exits non-zero, and every remote source", async () => {
    const calls = [];
    const exec = (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      if (cmd === "npm") {
        const e = new Error("exit 1");
        e.stdout = JSON.stringify({ metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 2, critical: 0, total: 2 } } });
        throw e;
      }
      if (cmd === "gh") return JSON.stringify([{ number: 3, title: "Bump x", url: "u", createdAt: "2026-12-30T00:00:00Z" }]);
      if (cmd === "git") return "";
      throw new Error(`unexpected ${cmd}`);
    };
    const fetchImpl = async (url, init = {}) => {
      if (url.startsWith("https://api.scorecard.dev/projects/github.com/o/r")) return { ok: true, json: async () => ({ score: 8, date: "2026-12-30", checks: [] }) };
      if (url.startsWith("https://ghcr.io/token")) return { ok: true, json: async () => ({ token: "t" }) };
      if (url.startsWith("https://ghcr.io/v2/")) {
        assert.equal(init.method, "HEAD");
        assert.equal(init.headers.authorization, "Bearer t");
        return { ok: true, headers: new Map([["docker-content-digest", DIGEST]]) };
      }
      if (url === "https://pypi.org/pypi/atheris/json") return { ok: true, json: async () => ({ info: { version: "3.1.0" }, releases: { "3.1.0": [{ upload_time_iso_8601: "2026-06-17T00:00:00Z" }] } }) };
      return { ok: false, status: 404 };
    };
    const data = await collect({ root: repo(), repo: "o/r", offline: false, fetchImpl, exec });
    assert.equal(data.audits[0].vulnerabilities.high, 2);
    assert.equal(data.scorecard.score, 8);
    assert.equal(data.dependabot[0].number, 3);
    assert.equal(data.zap.current, DIGEST);
    assert.equal(data.atheris.latest, "3.1.0");
    assert.ok(calls.some((c) => c === "npm audit --json --package-lock-only"));
    assert.ok(calls.some((c) => c.startsWith("gh pr list --repo o/r --app dependabot --state open")));
  });

  test("offline makes no network calls and marks remote items unknown", async () => {
    const fetchImpl = async () => assert.fail("no fetch offline");
    const exec = (cmd) => (cmd === "git" ? "" : assert.fail(`no ${cmd} offline`));
    const data = await collect({ root: repo(), repo: null, offline: true, fetchImpl, exec });
    assert.equal(data.scorecard.error, "offline");
    assert.equal(data.audits[0].error, "offline");
    assert.equal(data.zap.digest, DIGEST);
    assert.equal(data.atheris.version, "3.1.0");
  });
});

describe("one issue, created or updated", () => {
  const fakeGh = (existing) => {
    const calls = [];
    const exec = (cmd, args) => {
      calls.push(args);
      if (args[0] === "issue" && args[1] === "list") return JSON.stringify(existing);
      if (args[1] === "create") return "https://github.com/o/r/issues/9\n";
      return "";
    };
    return { calls, exec };
  };

  test("edits the oldest open issue whose title matches exactly", () => {
    const { calls, exec } = fakeGh([
      { number: 12, title: `${TITLE} (old copy)` },
      { number: 7, title: TITLE },
      { number: 8, title: TITLE },
    ]);
    assert.equal(upsertIssue({ repo: "o/r", body: "b", exec }), "updated issue #7");
    const edit = calls.find((a) => a[1] === "edit");
    assert.deepEqual(edit.slice(0, 5), ["issue", "edit", "7", "--repo", "o/r"]);
    assert.ok(!calls.some((a) => a[1] === "create"));
  });

  test("creates the issue when none is open", () => {
    const { calls, exec } = fakeGh([{ number: 12, title: "Something else" }]);
    assert.equal(upsertIssue({ repo: "o/r", body: "b", exec }), "created https://github.com/o/r/issues/9");
    const create = calls.find((a) => a[1] === "create");
    assert.deepEqual(create.slice(0, 6), ["issue", "create", "--repo", "o/r", "--title", TITLE]);
  });
});

describe("command line", () => {
  test("--dry-run --offline prints the body and needs no repo or token", async () => {
    const out = [];
    const code = await main(["--dry-run", "--offline", "--root", ROOT, "--now", NOW.toISOString()], {
      log: (m) => out.push(m),
      error: (m) => out.push(m),
      env: {},
      exec: (cmd) => (cmd === "git" ? "" : assert.fail(`no ${cmd}`)),
      fetchImpl: async () => assert.fail("no fetch"),
    });
    assert.equal(code, 0, out.join("\n"));
    assert.match(out.join("\n"), /## Monthly routine \(from docs\/operations\.md\)/);
  });

  test("rejects a bad repo name, a bad age and a missing repo for a real run", () => {
    assert.throws(() => parseArgs(["--repo", "o/r; rm -rf /"], {}), /owner\/name/);
    assert.throws(() => parseArgs(["--repo", "o/r", "--max-age-days", "0"], {}), /positive/);
    assert.throws(() => parseArgs([], {}), /--repo owner\/name is required/);
    assert.equal(parseArgs([], { GITHUB_REPOSITORY: "o/r" }).repo, "o/r");
  });
});
