/**
 * Checks a restored backup (run by scripts/restore-drill.sh, never by `npm test`):
 *  1. the dump loads into an empty database,
 *  2. every table has exactly the rows the source had at export time,
 *  3. the tamper-evident audit chain still verifies,
 *  4. today's migrations apply on top of it (an old backup can be brought up to the current schema),
 *  5. the Worker answers /healthz against the restored data.
 */
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { verifyAuditChain } from "../src/audit-log";

const drill = env as unknown as typeof env & { RESTORE_SQL: string; EXPECTED_COUNTS: string };

/** Splits a `wrangler d1 export` dump into statements: ";" at the end of a line, outside quotes. */
function statements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    cur += c;
    if (quote) {
      if (c === quote) quote = sql[i + 1] === quote ? (cur += sql[++i], quote) : null; // '' or "" is an escaped quote
    } else if (c === "'" || c === '"') {
      quote = c;
    } else if (c === ";" && (sql[i + 1] === "\n" || i + 1 === sql.length)) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

describe("restore drill", () => {
  it("loads the dump into an empty database", async () => {
    const stmts = statements(drill.RESTORE_SQL).filter((s) => !/^PRAGMA /i.test(s));
    expect(stmts.length).toBeGreaterThan(0);
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50).map((s) => env.DB.prepare(s)));
  });

  it("has exactly the rows the source had", async () => {
    const expected = JSON.parse(drill.EXPECTED_COUNTS) as Record<string, number>;
    expect(Object.keys(expected).length).toBeGreaterThan(0);
    for (const [table, n] of Object.entries(expected)) {
      // audit: allow sql-string-interpolation -- table names come from the drill's own EXPECTED_COUNTS, quotes stripped; no user input
      expect({ table, rows: await env.DB.prepare(`SELECT COUNT(*) AS n FROM "${table.replace(/"/g, "")}"`).first("n") }).toEqual({ table, rows: n });
    }
  });

  it("still has an intact audit chain", async () => {
    expect(await verifyAuditChain(env)).toEqual({ ok: true });
  });

  it("migrates to the current schema", async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    const applied = (await env.DB.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{ name: string }>()).results.map((r) => r.name);
    expect(applied).toEqual(env.TEST_MIGRATIONS.map((m) => m.name));
  });

  it("serves the app from the restored data", async () => {
    const res = await SELF.fetch("http://localhost:8787/healthz");
    expect(await res.json()).toEqual({ ok: true, db: "ok" });
  });
});
