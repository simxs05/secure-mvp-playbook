import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scanPaths, scanText } from "../scripts/check-client-bundle.mjs";

const SCRIPT = join(__dirname, "..", "scripts", "check-client-bundle.mjs");
const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
// Fake keys are generated here, never committed: a secret scanner on this repo must stay quiet.
const jwt = (role: string) => [b64url({ alg: "HS256", typ: "JWT" }), b64url({ iss: "supabase", ref: "example", role, iat: 1 }), "c2lnbmF0dXJlLW5vdC1yZWFs"].join(".");
const root = mkdtempSync(join(tmpdir(), "bundle-check-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function fixture(name: string, files: Record<string, string>): string {
  const dir = join(root, name);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}
const run = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

describe("client bundle secret check", () => {
  const clean = fixture("clean", {
    "chunks/app.js": `const url="https://example.supabase.co";\nconst anon="${jwt("anon")}";\nfetch(process.env.NEXT_PUBLIC_API);`,
    "chunks/env.js": "const CRON_SECRET=process.env.CRON_SECRET;",
  });
  const leaking = fixture("leaking", {
    "chunks/ok.js": "console.log('hello');",
    "chunks/admin.js": `// server code pulled into a client component\nconst key="${jwt("service_role")}";`,
  });

  it("passes a clean bundle, including the public anon key", () => {
    expect(scanPaths([clean]).hits).toEqual([]);
    const res = run(clean);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("no secrets found");
  });

  it("fails on a service-role JWT and prints file:line without the key", () => {
    const res = run(leaking);
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/chunks\/admin\.js:2: Supabase service-role JWT/);
    expect(res.stderr).not.toContain(jwt("service_role"));
  });

  it("recognises the other secret formats", () => {
    const samples: [string, string][] = [
      ["Webhook signing secret", "whsec_" + "A".repeat(32)],
      ["Stripe secret or restricted key", "sk_live_" + "a1".repeat(12)],
      ["Supabase secret key", "sb_secret_" + "b2".repeat(12)],
      ["Private key", "-----BEGIN " + "PRIVATE KEY-----"],
      ["AWS access key ID", "AKIA" + "Z".repeat(16)],
      ["Secret-looking assignment", "STRIPE_WEBHOOK_SECRET=" + "c3".repeat(8)],
    ];
    for (const [rule, text] of samples) expect(scanText(`x\n${text}`)).toEqual([expect.objectContaining({ line: 2, rule })]);
    expect(scanText("const PASSWORD=process.env.PASSWORD")).toEqual([]);
  });

  it("refuses to pass when there is nothing to scan", () => {
    const res = run(join(root, "does-not-exist"));
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("run `next build` first");
  });
});
