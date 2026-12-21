import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  checkDrift,
  loadSchemas,
  looksPersonal,
  mdCell,
  mermaidText,
  parseSchema,
  readMigrations,
  renderDataFlow,
  renderRopa,
  stripComments,
  tableOf,
} from "../generate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "fixture");
const SCRIPT = resolve(HERE, "..", "generate.mjs");
const REPO = resolve(HERE, "..", "..", "..");
const fixtureInventory = () => JSON.parse(readFileSync(join(FIXTURE, "inventory.json"), "utf8"));
const tmp = [];
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tempCopy = () => {
  const d = mkdtempSync(join(tmpdir(), "privacy-docs-"));
  tmp.push(d);
  cpSync(FIXTURE, d, { recursive: true });
  return d;
};
const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

describe("SQL parsing", () => {
  test("reads columns through comments, constraints, nested parens, quotes and schema prefixes", () => {
    const t = readMigrations(join(FIXTURE, "migrations"));
    assert.deepEqual([...t.get("customers")].sort(), ["created_at", "email", "id", "last_ip", "phone", "plan"]);
    assert.deepEqual([...t.get("orders")].sort(), ["amount", "customer_id", "id", "note", "shipping_address"]);
    assert.deepEqual([...t.get("widgets")].sort(), ["id", "name"], "RENAME COLUMN is followed");
  });

  test("DROP COLUMN and DROP TABLE remove what they drop; ADD CONSTRAINT adds no column", () => {
    const t = parseSchema("CREATE TABLE a (x int, email text); ALTER TABLE a ADD CONSTRAINT c UNIQUE (x); ALTER TABLE a DROP COLUMN email; CREATE TABLE b (y int); DROP TABLE IF EXISTS b;");
    assert.deepEqual([...t.get("a")], ["x"]);
    assert.equal(t.has("b"), false);
  });

  test("comment stripping leaves string literals alone", () => {
    assert.equal(stripComments("select '--not a comment' -- gone\n/* gone */x").replace(/\s+/g, " ").trim(), "select '--not a comment' x");
  });

  test("tableOf finds the table in the store name, without schema", () => {
    assert.equal(tableOf({ store: "Supabase Postgres, table public.memberships" }), "memberships");
    assert.equal(tableOf({ store: "Cloudflare Workers logs" }), null);
    assert.equal(tableOf({ store: "x", table: "public.Users" }), "users");
  });
});

describe("personal-looking columns", () => {
  test("flags identifiers, contact and location fields", () => {
    for (const c of ["email", "to_addr", "first_name", "fullName", "user_agent", "date_of_birth", "phone_number", "ip", "last_ip", "home_address", "geo_lat", "postcode"])
      assert.equal(looksPersonal(c), true, c);
  });
  test("does not flag ordinary columns", () => {
    for (const c of ["id", "status", "created_at", "token_hash", "amount", "plan", "window", "scopes", "description", "zipped"])
      assert.equal(looksPersonal(c), false, c);
  });
});

describe("drift check", () => {
  test("the fixture inventory matches its migrations", () => {
    const inv = fixtureInventory();
    assert.deepEqual(checkDrift(inv, loadSchemas(inv, FIXTURE)), []);
  });

  test("fails on a personal column missing from the inventory", () => {
    const inv = fixtureInventory();
    inv.personalData[0].fields = ["email", "created_at"]; // phone and last_ip now unlisted
    const problems = checkDrift(inv, loadSchemas(inv, FIXTURE));
    assert.equal(problems.length, 2);
    assert.match(problems[0], /shop\/customers\.last_ip looks like personal data/);
    assert.match(problems[1], /shop\/customers\.phone looks like personal data/);
  });

  test("fails on a listed field or table that no longer exists", () => {
    const inv = fixtureInventory();
    inv.personalData[0].fields.push("full_name"); // dropped in 0002
    inv.personalData.push({ example: "shop", store: "Postgres, table leads", fields: ["email"] });
    const problems = checkDrift(inv, loadSchemas(inv, FIXTURE));
    assert.deepEqual(problems, [
      "inventory lists shop/customers.full_name, but that column does not exist in the migrations",
      "inventory lists shop/leads, but no migration creates table \"leads\"",
    ]);
  });

  test("notPersonal excuses a column only with a table and column, and must point at a real column", () => {
    const inv = fixtureInventory();
    inv.notPersonal = [{ store: "widgets", reason: "no columns given" }];
    assert.deepEqual(checkDrift(inv, loadSchemas(inv, FIXTURE)), [
      "shop/widgets.name looks like personal data but is not in the inventory (add it to personalData, or to notPersonal with a reason)",
    ]);
    inv.notPersonal = [{ store: "w", example: "shop", table: "widgets", columns: ["name", "gone"], reason: "r" }];
    assert.deepEqual(checkDrift(inv, loadSchemas(inv, FIXTURE)), ["notPersonal lists shop/widgets.gone, but that column does not exist in the migrations"]);
  });

  test("a new migration that adds a personal column fails the CLI check", () => {
    const d = tempCopy();
    assert.equal(cli("--check", "--root", d, "--inventory", "inventory.json").status, 0);
    writeFileSync(join(d, "migrations", "0003_more.sql"), "ALTER TABLE orders ADD COLUMN billing_email TEXT;\n");
    const r = cli("--check", "--root", d, "--inventory", "inventory.json");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /shop\/orders\.billing_email looks like personal data/);
  });

  test("a missing migrations dir is an error, not a pass", () => {
    const d = tempCopy();
    const inv = fixtureInventory();
    inv.migrations.shop = "nope";
    writeFileSync(join(d, "inventory.json"), JSON.stringify(inv));
    const r = cli("--check", "--root", d, "--inventory", "inventory.json");
    assert.equal(r.status, 2);
    assert.match(r.stderr, /migrations dir for "shop" not found/);
  });
});

describe("rendering", () => {
  test("data-flow: one store node per entry, labelled edges, third parties from browser or server", () => {
    const md = renderDataFlow(fixtureInventory());
    assert.match(md, /```mermaid\nflowchart LR/);
    assert.match(md, /app -->\|"email, phone, last_ip, created_at"\| s_shop_customers/);
    assert.match(md, /s_shop_app_logs\[\("App logs"\)\]/);
    assert.match(md, /app -\.->\|"Recipient #lt;email#gt; address\."\| tp_api_mail_example/);
    assert.match(md, /user -\.->\|"TODO data shared"\| tp_cdn_example_net/);
    assert.match(md, /\| cdn\.example\.net \| \*\*TODO:\*\* processor \| browser \|/);
  });

  test("ropa: Art. 30 headings filled from the inventory, TODO where it is silent, never invented", () => {
    const md = renderRopa(fixtureInventory());
    assert.match(md, /Name and contact: Example Shop Ltd, privacy@example.com/);
    assert.match(md, /### Postgres, table customers \(example: shop\)/);
    assert.match(md, /\*\*Categories of data subjects \(c\):\*\* Customers/);
    assert.match(md, /\*\*Retention \(f\):\*\* Deleted 30 days after the account is closed\./);
    const orders = md.slice(md.indexOf("### Postgres, table public.orders"), md.indexOf("### App logs"));
    for (const h of ["Categories of data subjects", "Recipients", "Transfers to third countries", "Retention", "Security measures"])
      assert.match(orders, new RegExp(`${h}[^:]*:\\*\\* \\*\\*TODO:\\*\\*`), h);
    assert.match(md, /\| Mail Co \| api\.mail\.example \| Email\. \| Recipient <email> address\. \| \*\*TODO:\*\* country/);
  });

  test("escaping: labels and cells cannot be broken by quotes, pipes or newlines", () => {
    assert.equal(mermaidText('a "b" | `c` #d; <e>\n f'), "a 'b' / 'c' #35;d; #lt;e#gt; f");
    assert.equal(mdCell("a | b\\c\nd"), "a \\| b\\\\c d");
    const md = renderDataFlow({ personalData: [{ example: "x", store: 'evil"] --> hack', fields: ['a"|b'] }], thirdPartyHosts: [] });
    const mermaid = md.slice(md.indexOf("```mermaid"), md.lastIndexOf("```"));
    assert.doesNotMatch(mermaid, /evil"\]/);
    assert.match(md, /app -->\|"a'\/b"\|/);
  });

  test("output is deterministic (CI regenerates and diffs it)", () => {
    const inv = fixtureInventory();
    assert.equal(renderDataFlow(inv), renderDataFlow(fixtureInventory()));
    assert.equal(renderRopa(inv), renderRopa(fixtureInventory()));
    assert.doesNotMatch(renderRopa(inv) + renderDataFlow(inv), /\d{4}-\d{2}-\d{2}T/, "no timestamps");
  });

  test("the CLI writes both files into --out", () => {
    const d = tempCopy();
    assert.equal(cli("--root", d, "--inventory", "inventory.json", "--out", "gen").status, 0);
    assert.match(readFileSync(join(d, "gen", "ropa.md"), "utf8"), /^# Record of processing activities/);
    assert.match(readFileSync(join(d, "gen", "data-flow.md"), "utf8"), /^# Data flow/);
  });
});

describe("this repo", () => {
  test("security/data-inventory.json matches the example migrations", () => {
    const inv = JSON.parse(readFileSync(join(REPO, "security", "data-inventory.json"), "utf8"));
    assert.deepEqual(checkDrift(inv, loadSchemas(inv, REPO)), []);
  });

  test("docs/privacy-generated is up to date", () => {
    const inv = JSON.parse(readFileSync(join(REPO, "security", "data-inventory.json"), "utf8"));
    assert.equal(readFileSync(join(REPO, "docs", "privacy-generated", "data-flow.md"), "utf8"), renderDataFlow(inv), "run: node tools/privacy-docs/generate.mjs");
    assert.equal(readFileSync(join(REPO, "docs", "privacy-generated", "ropa.md"), "utf8"), renderRopa(inv), "run: node tools/privacy-docs/generate.mjs");
  });
});

