import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { audit, entropy, gitignoreIgnores, isEnvFile, isExampleEnv, listFiles, looksReal, main, parseEnv } from "../env-audit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");

// Fixtures are written to a temp dir at run time. Fake keys are assembled from parts so this
// source file never contains a string shaped like a real key (gitleaks scans the whole history).
const fake = {
  github: "gh" + "p_" + "A1b2C3d4".repeat(5),
  stripe: "sk" + "_live_" + "Z9y8X7w6".repeat(3),
  aws: "AK" + "IA" + "QWERTYUIOPASDFGH",
  random: () => randomBytes(24).toString("base64url"),
};

const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Creates a fixture repo from { path: content } and returns its directory. */
function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "env-audit-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const GOOD_GITIGNORE = ".env\n.env.*\n!.env.example\n.dev.vars\n";
const rules = (findings) => findings.map((f) => f.rule).sort();

describe("env-audit: helpers", () => {
  test("classifies env files and examples", () => {
    for (const f of [".env", ".env.local", ".env.production", "apps/web/.env", ".dev.vars", "prod.env"]) {
      assert.ok(isEnvFile(f), f);
      assert.ok(!isExampleEnv(f), f);
    }
    for (const f of [".env.example", ".env.sample", ".env.template", ".dev.vars.example", "prod.env.example"]) {
      assert.ok(isEnvFile(f) && isExampleEnv(f), f);
    }
    for (const f of ["env.ts", "lib/env.ts", ".envrc", "environment.md", "src/dotenv.js"]) assert.ok(!isEnvFile(f), f);
  });

  test("parses KEY=value lines with export, quotes and trailing comments", () => {
    const parsed = parseEnv('export A=1\nB="two words" # note\nC=          # comment only\n# D=hidden\nE=\'x#y\'\nnot a line\n');
    assert.deepEqual(parsed.map(({ key, value }) => [key, value]), [["A", "1"], ["B", "two words"], ["C", ""], ["E", "x#y"]]);
    assert.equal(parsed[1].line, 2);
  });

  test("looksReal: provider key shapes and random values, not placeholders", () => {
    assert.equal(looksReal(fake.github), "GitHub token");
    assert.equal(looksReal(fake.stripe), "Stripe live secret key");
    assert.equal(looksReal(fake.aws), "AWS access key ID");
    assert.equal(looksReal(fake.random()), "high-entropy value");
    for (const v of ["", "changeme", "your-api-key-here", "sk_live_xxx", "<project>.supabase.co", "https://example.com/callback", "AKIAIOSFODNN7EXAMPLE", "true", "3000", "dev-only-not-a-real-secret"]) {
      assert.equal(looksReal(v), null, v);
    }
  });

  test("entropy: repeated characters score low, random bytes high", () => {
    assert.equal(entropy("aaaaaaaa"), 0);
    assert.ok(entropy(fake.random()) > 3.5);
  });

  test("gitignoreIgnores: last matching rule wins, negation re-includes", () => {
    assert.ok(gitignoreIgnores(".env\n", ".env"));
    assert.ok(gitignoreIgnores("/.env*\n", ".env"));
    assert.ok(gitignoreIgnores("**/.env\n", ".env"));
    assert.ok(!gitignoreIgnores(".env.*\n", ".env"));
    assert.ok(!gitignoreIgnores(".env\n!.env\n", ".env"));
    assert.ok(!gitignoreIgnores("node_modules/\n# .env\n", ".env"));
    assert.ok(!gitignoreIgnores(".env/\n", ".env"), "directory-only rule does not ignore a file");
  });
});

describe("env-audit: audit()", () => {
  test("a clean repo has no findings", () => {
    const dir = fixture({
      ".gitignore": GOOD_GITIGNORE,
      ".env.example": "API_KEY=\nDB_HOST=   # e.g. <project>.supabase.co\nPORT=3000\n",
      "README.md": "Copy .env.example to .env and fill it in from the password manager.\n",
    });
    assert.deepEqual(audit(dir), []);
  });

  test("committed-env: real env files are flagged, examples are not", () => {
    const dir = fixture({ ".gitignore": GOOD_GITIGNORE, ".env": "A=1\n", "apps/api/.env.production": "B=2\n", ".env.example": "A=\n" });
    const found = audit(dir).filter((f) => f.rule === "committed-env").map((f) => f.file).sort();
    assert.deepEqual(found, [".env", "apps/api/.env.production"]);
  });

  test("env-not-ignored: missing .gitignore, missing rule, and re-included .env", () => {
    assert.deepEqual(rules(audit(fixture({ "a.txt": "hi\n" }))), ["env-not-ignored"]);
    assert.deepEqual(rules(audit(fixture({ ".gitignore": "node_modules/\n" }))), ["env-not-ignored"]);
    assert.deepEqual(rules(audit(fixture({ ".gitignore": ".env\n!.env\n" }))), ["env-not-ignored"]);
  });

  test("example-real-value: flags real-looking values with the line number", () => {
    const dir = fixture({
      ".gitignore": GOOD_GITIGNORE,
      ".env.example": `PORT=3000\nGITHUB_TOKEN=${fake.github}\nSESSION_SECRET="${fake.random()}"\nSTRIPE_KEY=sk_live_xxx\n`,
    });
    const found = audit(dir);
    assert.deepEqual(found.map((f) => [f.rule, f.line]), [["example-real-value", 2], ["example-real-value", 3]]);
    assert.match(found[0].message, /GITHUB_TOKEN/);
    assert.ok(!found.some((f) => f.message.includes(fake.github)), "never echo the value itself");
  });

  test("secret-in-docs: key shapes in Markdown, placeholders ignored", () => {
    const dir = fixture({
      ".gitignore": GOOD_GITIGNORE,
      "docs/setup.md": `# Setup\n\nexport AWS_ACCESS_KEY_ID=${fake.aws}\n\nUse a key like sk_live_xxx (example).\n`,
    });
    const found = audit(dir);
    assert.deepEqual(found.map((f) => [f.rule, f.file, f.line]), [["secret-in-docs", "docs/setup.md", 3]]);
  });

  test("skips node_modules and build output when not in a git work tree", () => {
    const dir = fixture({ ".gitignore": GOOD_GITIGNORE, "node_modules/pkg/.env": "A=1\n", "dist/.env": "A=1\n" });
    assert.deepEqual(audit(dir), []);
  });

  test("in a git work tree only tracked files count", () => {
    const dir = fixture({ ".gitignore": GOOD_GITIGNORE, ".env": "A=1\n", ".env.example": "A=\n" });
    const git = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
    git("init", "-q");
    git("add", ".");
    assert.deepEqual(listFiles(dir).sort(), [".env.example", ".gitignore"]);
    assert.deepEqual(audit(dir), [], "an ignored, untracked .env is fine");
    git("add", "-f", ".env");
    assert.deepEqual(rules(audit(dir)), ["committed-env"]);
  });
});

describe("env-audit: CLI", () => {
  const quiet = () => {
    const out = [];
    return { out, io: { log: (s) => out.push(s), error: (s) => out.push(s) } };
  };

  test("exit 0 clean, 1 with findings and suggestions, 2 on bad usage", () => {
    const clean = fixture({ ".gitignore": GOOD_GITIGNORE });
    const dirty = fixture({ ".gitignore": GOOD_GITIGNORE, ".env": "A=1\n" });
    let q = quiet();
    assert.equal(main([clean], q.io), 0);
    q = quiet();
    assert.equal(main([dirty], q.io), 1);
    assert.match(q.out.join("\n"), /op run --env-file/);
    assert.match(q.out.join("\n"), /dotenvx run/);
    q = quiet();
    assert.equal(main([dirty, "--json"], q.io), 1);
    assert.equal(JSON.parse(q.out[0]).findings[0].rule, "committed-env");
    assert.equal(main(["--nope"], quiet().io), 2);
    assert.equal(main([join(clean, "missing")], quiet().io), 2);
  });

  test("this repository passes its own audit", () => {
    const q = quiet();
    assert.equal(main([ROOT], q.io), 0, q.out.join("\n"));
  });
});
