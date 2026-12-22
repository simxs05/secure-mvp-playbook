#!/usr/bin/env node
/**
 * Privacy docs generator and drift check (Node 22, no dependencies).
 *
 *   node tools/privacy-docs/generate.mjs                 write docs/privacy-generated/{data-flow,ropa}.md
 *   node tools/privacy-docs/generate.mjs --check         fail (exit 1) if the inventory and the migrations disagree
 *   options: --inventory <file>  (default security/data-inventory.json)
 *            --root <dir>        (default: the repo root; migration paths in the inventory are relative to it)
 *            --out <dir>         (default docs/privacy-generated, relative to the root)
 *
 * Inputs: security/data-inventory.json, plus the SQL migrations named in its "migrations" map
 * ({ "<example>": "<dir of .sql files>" }). CREATE TABLE and ALTER TABLE ... ADD COLUMN are parsed.
 *
 * The output is a starting point for a record of processing (GDPR Art. 30) and a data-flow picture.
 * It never invents a value: anything the inventory does not say becomes a TODO. Not legal advice.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..", "..");

// ---------- SQL parsing ----------

/** Removes -- line comments and block comments, leaving string literals alone. */
export function stripComments(sql) {
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'") {
      const end = sql.indexOf("'", i + 1);
      const stop = end === -1 ? sql.length : end + 1;
      out += sql.slice(i, stop);
      i = stop - 1;
    } else if (c === "-" && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i);
      i = nl === -1 ? sql.length : nl - 1;
    } else if (c === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 1;
      out += " ";
    } else out += c;
  }
  return out;
}

/** Splits on commas that are not inside parentheses or quotes. */
function splitTopLevel(body) {
  const parts = [];
  let depth = 0, cur = "", quote = null;
  for (const c of body) {
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"') { quote = c; cur += c; continue; }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { parts.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

const unquote = (id) => id.replace(/^["`[]|["`\]]$/g, "");
/** "public.orgs" -> "orgs". Tables are matched without schema. */
export const bareTable = (name) => unquote(name.split(".").pop()).toLowerCase();

const CONSTRAINT_START = /^(primary\s+key|foreign\s+key|unique|check|constraint|exclude)\b/i;
const IDENT = String.raw`(?:"[^"]+"|\x60[^\x60]+\x60|[A-Za-z_][\w$]*)`;
const QUALIFIED = String.raw`${IDENT}(?:\.${IDENT})?`;

/** Returns Map<table, Set<column>> for one SQL text. */
export function parseSchema(sql, tables = new Map()) {
  const text = stripComments(sql);
  const create = new RegExp(String.raw`create\s+(?:(?:global\s+|local\s+)?(?:temporary|temp|unlogged)\s+)?table\s+(?:if\s+not\s+exists\s+)?(${QUALIFIED})\s*\(`, "gi");
  let m;
  while ((m = create.exec(text))) {
    // Find the matching close paren for the column list.
    let depth = 1, i = create.lastIndex, quote = null;
    for (; i < text.length && depth > 0; i++) {
      const c = text[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === "'" || c === '"') quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
    }
    const body = text.slice(create.lastIndex, i - 1);
    const table = bareTable(m[1]);
    const cols = tables.get(table) ?? new Set();
    for (const part of splitTopLevel(body)) {
      if (CONSTRAINT_START.test(part) || /^like\s/i.test(part)) continue;
      const col = part.match(new RegExp(`^(${IDENT})`));
      if (col) cols.add(unquote(col[1]).toLowerCase());
    }
    tables.set(table, cols);
  }
  const alter = new RegExp(String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${QUALIFIED})\s+([^;]+);`, "gi");
  while ((m = alter.exec(text))) {
    const table = bareTable(m[1]);
    for (const action of splitTopLevel(m[2])) {
      const add = action.match(new RegExp(String.raw`^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(${IDENT})`, "i"));
      if (add && !CONSTRAINT_START.test(action.replace(/^add\s+/i, ""))) {
        if (!tables.has(table)) tables.set(table, new Set());
        tables.get(table).add(unquote(add[1]).toLowerCase());
      }
      const drop = action.match(new RegExp(String.raw`^drop\s+(?:column\s+)?(?:if\s+exists\s+)?(${IDENT})`, "i"));
      if (drop && tables.has(table) && !/^drop\s+constraint/i.test(action)) tables.get(table).delete(unquote(drop[1]).toLowerCase());
      const rename = action.match(new RegExp(String.raw`^rename\s+(?:column\s+)?(${IDENT})\s+to\s+(${IDENT})`, "i"));
      if (rename && tables.has(table) && !/^rename\s+to\s/i.test(action)) {
        tables.get(table).delete(unquote(rename[1]).toLowerCase());
        tables.get(table).add(unquote(rename[2]).toLowerCase());
      }
    }
  }
  const dropTable = new RegExp(String.raw`drop\s+table\s+(?:if\s+exists\s+)?(${QUALIFIED})`, "gi");
  while ((m = dropTable.exec(text))) tables.delete(bareTable(m[1]));
  return tables;
}

/** Reads every .sql file in a directory, in file-name order (the order migrations run in). */
export function readMigrations(dir) {
  const tables = new Map();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) parseSchema(readFileSync(join(dir, f), "utf8"), tables);
  return tables;
}

// ---------- What looks personal ----------

const PERSONAL_WORDS = new Set([
  "email", "mail", "name", "firstname", "lastname", "fullname", "surname", "username", "nickname",
  "ip", "phone", "mobile", "tel", "address", "addr", "street", "city", "postcode", "postal", "zip",
  "birth", "birthday", "birthdate", "dob", "age", "gender", "location", "geo", "lat", "lng", "lon",
  "latitude", "longitude", "useragent", "ua", "ssn", "passport", "iban", "tax", "vat",
]);

/** True if a column name looks like it holds personal data: email, to_addr, first_name, user_agent, date_of_birth... */
export function looksPersonal(column) {
  const words = column.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((w) => PERSONAL_WORDS.has(w))) return true;
  for (let i = 0; i + 1 < words.length; i++) if (PERSONAL_WORDS.has(words[i] + words[i + 1])) return true;
  return PERSONAL_WORDS.has(words.join(""));
}

// ---------- Inventory helpers ----------

/** "Cloudflare D1, table subscribers" -> "subscribers"; null if the store is not a table (logs, platform auth). */
export function tableOf(entry) {
  if (entry.table) return bareTable(entry.table);
  const m = /\btable\s+([\w.$"]+)/i.exec(entry.store ?? "");
  return m ? bareTable(m[1]) : null;
}

export function loadSchemas(inventory, root) {
  const schemas = new Map();
  for (const [example, dir] of Object.entries(inventory.migrations ?? {})) {
    const abs = resolve(root, dir);
    if (!existsSync(abs)) throw new Error(`migrations dir for "${example}" not found: ${dir}`);
    schemas.set(example, readMigrations(abs));
  }
  return schemas;
}

/**
 * Drift between the inventory and the schema. Returns a list of human-readable problems:
 *  - a column that looks personal is in a migration but not in the inventory (and not excused in notPersonal)
 *  - the inventory lists a field, or a table, that no migration creates any more
 */
export function checkDrift(inventory, schemas) {
  const problems = [];
  const listed = new Map(); // "example/table" -> Set(fields)
  for (const e of inventory.personalData ?? []) {
    const table = tableOf(e);
    if (!table || !schemas.has(e.example)) continue;
    const key = `${e.example}/${table}`;
    const cols = schemas.get(e.example).get(table);
    if (!cols) {
      problems.push(`inventory lists ${key}, but no migration creates table "${table}"`);
      continue;
    }
    const set = listed.get(key) ?? new Set();
    for (const f of e.fields ?? []) {
      set.add(f.toLowerCase());
      if (!cols.has(f.toLowerCase())) problems.push(`inventory lists ${key}.${f}, but that column does not exist in the migrations`);
    }
    listed.set(key, set);
  }
  const excused = new Set();
  for (const n of inventory.notPersonal ?? []) {
    if (!n.example || !n.table) continue;
    const table = bareTable(n.table);
    const cols = schemas.get(n.example)?.get(table);
    for (const c of n.columns ?? []) {
      excused.add(`${n.example}/${table}.${c.toLowerCase()}`);
      if (schemas.has(n.example) && !cols?.has(c.toLowerCase())) problems.push(`notPersonal lists ${n.example}/${table}.${c}, but that column does not exist in the migrations`);
    }
  }
  for (const [example, tables] of [...schemas].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [table, cols] of [...tables].sort(([a], [b]) => a.localeCompare(b))) {
      for (const col of [...cols].sort()) {
        if (!looksPersonal(col)) continue;
        const key = `${example}/${table}`;
        if (listed.get(key)?.has(col) || excused.has(`${key}.${col}`)) continue;
        problems.push(`${key}.${col} looks like personal data but is not in the inventory (add it to personalData, or to notPersonal with a reason)`);
      }
    }
  }
  return problems;
}

// ---------- Rendering ----------

const TODO = (what) => `**TODO:** ${what}`;
const HEADER = (title) =>
  `# ${title}\n\n` +
  `<!-- Generated by tools/privacy-docs/generate.mjs from security/data-inventory.json and the SQL migrations. Do not edit by hand: change the inventory and regenerate. -->\n\n` +
  `Generated from [\`security/data-inventory.json\`](../../security/data-inventory.json) and the migrations it names. ` +
  `Engineering documentation, not legal advice. Every **TODO** is something the inventory does not record: fill it in the inventory, never here.\n\n`;

/**
 * Text inside a quoted Mermaid label ("..."): a double quote would end the label, a backtick starts a markdown
 * string, a pipe ends an edge label, and "#word;" is read as an entity code. Everything else is kept.
 */
export function mermaidText(s) {
  return String(s)
    .replace(/"/g, "'")
    .replace(/`/g, "'")
    .replace(/\|/g, "/")
    .replace(/#/g, "#35;")
    .replace(/</g, "#lt;")
    .replace(/>/g, "#gt;")
    .replace(/\s+/g, " ")
    .trim();
}
/** Markdown table cell: escape pipes and backslashes, keep it on one line. */
export function mdCell(s) {
  return String(s ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}
const nodeId = (prefix, s) => `${prefix}_${String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;

export function renderDataFlow(inventory) {
  const entries = inventory.personalData ?? [];
  const hosts = inventory.thirdPartyHosts ?? [];
  const lines = ["```mermaid", "flowchart LR", '  user(["Browser: the person using the product"])', '  app["Your app: server code"]'];
  const examples = [...new Set(entries.map((e) => e.example))];
  const seen = new Set();
  for (const ex of examples) {
    lines.push(`  subgraph ${nodeId("ex", ex)}["Example: ${mermaidText(ex)}"]`);
    for (const e of entries.filter((x) => x.example === ex)) {
      let id = nodeId(`s_${ex}`, tableOf(e) ?? e.store);
      while (seen.has(id)) id += "_x";
      seen.add(id);
      e._node = id;
      lines.push(`    ${id}[("${mermaidText(e.store)}")]`);
    }
    lines.push("  end");
  }
  const submitted = [...new Set(entries.flatMap((e) => e.fields ?? []))];
  lines.push(`  user -->|"requests: ${mermaidText(submitted.length ? "personal data as listed below" : "none listed")}"| app`);
  for (const e of entries) lines.push(`  app -->|"${mermaidText((e.fields ?? []).join(", ")) || "TODO fields"}"| ${e._node}`);
  for (const h of hosts) {
    const id = nodeId("tp", h.host);
    lines.push(`  ${id}{{"${mermaidText(`${h.processor ?? "TODO processor"}: ${h.host}`)}"}}`);
    const label = mermaidText(h.dataShared ?? "TODO data shared");
    for (const from of h.contactedFrom ?? []) lines.push(`  ${from === "browser" ? "user" : "app"} -.->|"${label}"| ${id}`);
  }
  for (const c of inventory.configurableHosts ?? []) {
    const id = nodeId("cfg", c.setting);
    lines.push(`  ${id}{{"${mermaidText(`Configurable: ${c.setting}`)}"}}`);
    lines.push(`  app -.->|"see note"| ${id}`);
  }
  lines.push("```");
  for (const e of entries) delete e._node;

  const out = [HEADER("Data flow"), "Solid arrows: personal data stored. Dotted arrows: data sent to a third party (each one receives at least the IP address of whoever makes the request).\n", ...lines, ""];
  out.push("## Stores", "", "| Example | Store | Fields | Source |", "|---|---|---|---|");
  for (const e of entries) out.push(`| ${mdCell(e.example)} | ${mdCell(e.store)} | ${mdCell((e.fields ?? []).join(", ")) || TODO("fields")} | ${mdCell(e.source) || TODO("source")} |`);
  out.push("", "## Third parties", "", "| Host | Processor | Contacted from | Data shared |", "|---|---|---|---|");
  for (const h of hosts) out.push(`| ${mdCell(h.host)} | ${mdCell(h.processor) || TODO("processor")} | ${mdCell((h.contactedFrom ?? []).join(", ")) || TODO("contactedFrom")} | ${mdCell(h.dataShared) || TODO("dataShared")} |`);
  for (const c of inventory.configurableHosts ?? []) out.push(`| set by \`${mdCell(c.setting)}\` | ${TODO("depends on configuration")} | server | ${mdCell(c.note)} |`);
  return out.join("\n") + "\n";
}

const val = (v, what) => (v === undefined || v === null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === "") ? TODO(what) : Array.isArray(v) ? v.join(", ") : String(v));

export function renderRopa(inventory) {
  const c = inventory.controller ?? {};
  const out = [HEADER("Record of processing activities (draft)")];
  out.push(
    "Laid out under the headings of GDPR Art. 30(1). The Art. 30(5) exemption for organisations under 250 staff does not apply if the processing is not occasional, is likely to result in a risk to people's rights and freedoms, or includes special-category or criminal-offence data, so a product that processes user data every day should keep one. " +
      "Lawful basis is not an Art. 30 heading; it is included because you need it for the privacy notice (Art. 13(1)(c)).\n",
  );
  out.push("## Controller (Art. 30(1)(a))", "", `- Name and contact: ${val(c.name, "controller name and contact details")}`, `- Representative (Art. 27), if any: ${val(c.representative, "EU/UK representative, or 'not required' with the reason")}`, `- Data protection officer, if any: ${val(c.dpo, "DPO contact, or 'not appointed' with the reason")}`, "");
  out.push("## Processing activities", "");
  for (const e of inventory.personalData ?? []) {
    out.push(`### ${e.store}${e.example ? ` (example: ${e.example})` : ""}`, "");
    out.push(`- **Purpose (b):** ${val(e.purpose, "purpose")}`);
    out.push(`- **Lawful basis (Art. 6):** ${val(e.lawfulBasis, "lawful basis")}`);
    out.push(`- **Categories of data subjects (c):** ${val(e.dataSubjects, "who this data is about (customers, subscribers, admins...)")}`);
    out.push(`- **Categories of personal data (c):** ${val(e.fields, "fields")}`);
    out.push(`- **Recipients (d):** ${val(e.recipients, "who receives this data; see the processor list below")}`);
    out.push(`- **Transfers to third countries (e):** ${val(e.transfers, "where the store is hosted, and the transfer mechanism if outside the EEA")}`);
    out.push(`- **Retention (f):** ${val(e.retention, "how long, and what deletes it")}`);
    out.push(`- **Security measures (g):** ${val(e.security ?? e.notes, "technical and organisational measures for this data")}`);
    out.push(`- **Source in code:** ${val(e.source, "source")}`, "");
  }
  out.push("## Processors and other recipients", "", "| Recipient | Host | Purpose | Data shared | Location and transfer mechanism |", "|---|---|---|---|---|");
  for (const h of inventory.thirdPartyHosts ?? [])
    out.push(`| ${mdCell(h.processor) || TODO("processor")} | ${mdCell(h.host)} | ${mdCell(h.purpose) || TODO("purpose")} | ${mdCell(h.dataShared) || TODO("dataShared")} | ${mdCell(h.transfers) || TODO("country, DPA signed, and transfer mechanism (adequacy, DPF, SCCs)")} |`);
  out.push("", "## Security measures in general (Art. 30(1)(g), Art. 32)", "", val(inventory.securityMeasures, "a short description, for example: see security/invariants.json and the chapters of this playbook you applied"), "");
  return out.join("\n");
}

// ---------- CLI ----------

function parseArgs(argv) {
  const opts = { check: false, inventory: null, root: REPO_ROOT, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") opts.check = true;
    else if (a === "--inventory") opts.inventory = argv[++i];
    else if (a === "--root") opts.root = resolve(argv[++i]);
    else if (a === "--out") opts.out = argv[++i];
    else throw new Error(`unknown argument: ${a}`);
  }
  opts.inventory = resolve(opts.root, opts.inventory ?? "security/data-inventory.json");
  opts.out = resolve(opts.root, opts.out ?? "docs/privacy-generated");
  return opts;
}

export function main(argv) {
  const opts = parseArgs(argv);
  const inventory = JSON.parse(readFileSync(opts.inventory, "utf8"));
  const schemas = loadSchemas(inventory, opts.root);
  if (opts.check) {
    const problems = checkDrift(inventory, schemas);
    if (problems.length) {
      console.error(`Privacy inventory drift (${problems.length}):\n` + problems.map((p) => `  - ${p}`).join("\n"));
      return 1;
    }
    const n = [...schemas.values()].reduce((s, t) => s + t.size, 0);
    console.error(`Inventory matches the migrations (${n} tables in ${schemas.size} example(s)).`);
    return 0;
  }
  mkdirSync(opts.out, { recursive: true });
  writeFileSync(join(opts.out, "data-flow.md"), renderDataFlow(inventory));
  writeFileSync(join(opts.out, "ropa.md"), renderRopa(inventory));
  console.error(`Wrote data-flow.md and ropa.md to ${opts.out}`);
  return 0;
}

/** True when this file is the script Node was started with. Compares real paths on both sides: Node resolves
 * symlinks for import.meta.url but not for argv[1], so a plain comparison is false through a symlinked folder
 * and the script would silently do nothing and exit 0 (fail-open). */
function isMainModule() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(String(e.message ?? e));
    process.exitCode = 2;
  }
}
