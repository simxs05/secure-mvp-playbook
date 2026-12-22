import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScript, semanticScan } from "../security-semantic.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TS = loadTypeScript(REPO);
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Writes files into a temp root; every line counts as added unless `old` lists the path. */
function project(files, old = []) {
  const root = mkdtempSync(join(tmpdir(), "semantic-"));
  tmp.push(root);
  const diff = [];
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
    if (!old.includes(path)) diff.push({ path, added: text.split("\n").map((t, i) => ({ line: i + 1, text: t })), removed: [] });
  }
  return { root, diff };
}
const rules = (r) => r.findings.map((f) => `${f.rule}@${f.file}:${f.line}`).sort();

const modes = [["regex fallback", null]];
if (TS) modes.unshift(["TypeScript AST", TS]);
else test("TypeScript AST mode", { skip: "typescript not installed under examples/worker or examples/vercel (run npm ci there)" }, () => {});

for (const [label, ts] of modes) {
  describe(`semantic layer (${label})`, () => {
    test("flags a Math.random value that reaches a token through a variable, not one used for jitter", () => {
      const { root, diff } = project({
        "src/tokens.ts": ["const r = Math.random().toString(36).slice(2);", "export const resetToken = r;", ""].join("\n"),
        "src/jitter.ts": ["const r = Math.random();", "export const delayMs = r * 100;", ""].join("\n"),
      });
      const res = semanticScan(diff, { root, ts });
      assert.equal(res.mode, ts ? "typescript" : "regex");
      assert.deepEqual(rules(res), ["insecure-random-flow@src/tokens.ts:2"]);
    });

    test("flags an Origin header reflected into Access-Control-Allow-Origin through a variable, unless it is checked", () => {
      const { root, diff } = project({
        "src/cors.ts": ['export function h(req: Request, res: Response) {', '  const o = req.headers.get("Origin");', '  res.headers.set("Access-Control-Allow-Origin", o);', "}", ""].join("\n"),
        "src/cors-ok.ts": ['const ALLOWED = ["https://app.example.com"];', 'export function h(req: Request, res: Response) {', '  const o = req.headers.get("Origin");', '  if (o && ALLOWED.includes(o)) res.headers.set("Access-Control-Allow-Origin", o);', "}", ""].join("\n"),
      });
      assert.deepEqual(rules(semanticScan(diff, { root, ts })), ["cors-origin-reflected@src/cors.ts:3"]);
    });

    test("flags a client file importing a helper that reads the service-role key", () => {
      const { root, diff } = project({
        "components/Widget.tsx": ['import { admin } from "../lib/admin";', 'import { anon } from "../lib/public";', "export const W = () => admin && anon;", ""].join("\n"),
        "lib/admin.ts": ["export const admin = process.env.SUPABASE_SERVICE_ROLE_KEY;", ""].join("\n"),
        "lib/public.ts": ["export const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;", ""].join("\n"),
        "server/route.ts": ['import { admin } from "../lib/admin";', "export const x = admin;", ""].join("\n"),
      }, ["lib/admin.ts", "lib/public.ts"]);
      assert.deepEqual(rules(semanticScan(diff, { root, ts })), ["service-role-via-import@components/Widget.tsx:1"]);
    });

    test("old code in a touched file is not reported; only added source or sink lines count", () => {
      const { root } = project({ "src/tokens.ts": ["const r = Math.random().toString(36);", "export const sessionId = r;", "export const unrelated = 1;", ""].join("\n") });
      const diff = [{ path: "src/tokens.ts", added: [{ line: 3, text: "export const unrelated = 1;" }], removed: [] }];
      assert.deepEqual(rules(semanticScan(diff, { root, ts })), []);
    });
  });
}
