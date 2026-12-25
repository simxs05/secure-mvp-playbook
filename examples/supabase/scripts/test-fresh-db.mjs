#!/usr/bin/env node
/**
 * Applies every migration to a brand-new database, runs the pgTAP suite there and drops the database.
 * Used by the mutation harness (docs/24-security-gates.md, section 4), which needs a clean database per mutant
 * in about a second. `supabase test db` against the real local Supabase stays the authoritative run.
 *
 *   PGTAP_ADMIN_URL=postgresql://user:pass@host:port/postgres node scripts/test-fresh-db.mjs
 *
 * PGTAP_ADMIN_URL must be a superuser on a LOCAL throwaway server: anything but localhost is refused.
 * Two differences from hosted Supabase, both emulated below: the browser roles' wide default grants (so a
 * dropped REVOKE is noticed) and pg_cron, which can only be installed in one database per server.
 * Exit code: 0 every assertion passed, 1 otherwise. Needs psql and the pgtap extension. No npm dependencies.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "supabase");
const adminUrl = process.env.PGTAP_ADMIN_URL;
if (!adminUrl) fail("PGTAP_ADMIN_URL is not set");
const admin = new URL(adminUrl);
if (!["localhost", "127.0.0.1", "[::1]"].includes(admin.hostname)) fail(`refusing to run against ${admin.hostname}: local servers only`);

function fail(message) {
  console.error(`test-fresh-db: ${message}`);
  process.exit(1);
}

function psql(url, sql) {
  const r = spawnSync("psql", [url, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: sql, encoding: "utf8" });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}` };
}

const SETUP = `
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
end $$;
create schema extensions;
grant usage on schema extensions, public to anon, authenticated, service_role;
create extension pgtap with schema extensions;
grant execute on all functions in schema extensions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const CRON_CREATE = "create extension if not exists pg_cron with schema pg_catalog;";
const CRON_STUB = `
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
create table cron.job_run_details (runid bigserial primary key, jobid bigint, end_time timestamptz);
create function cron.schedule(text, text, text) returns bigint language sql as
  $$ insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
     on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
`;

const read = (dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(".sql")).sort().map((f) => [f, readFileSync(join(ROOT, dir, f), "utf8")]);
const SEARCH_PATH = "set search_path = public, extensions;\n";

const name = `pgtap_${randomBytes(6).toString("hex")}`;
const url = new URL(admin);
url.pathname = `/${name}`;

const created = psql(admin.href, `create database ${name} template template0;`);
if (!created.ok) fail(`cannot create a database: ${created.out}`);
let problem = null;
try {
  const steps = [["setup", SETUP], ...read("migrations").map(([f, sql]) => [f, SEARCH_PATH + sql.replace(CRON_CREATE, () => CRON_STUB)])];
  for (const [label, sql] of steps) {
    const r = psql(url.href, sql);
    if (!r.ok) { problem = `${label} failed:\n${r.out}`; break; }
  }
  if (!problem) {
    for (const [f, sql] of read("tests")) {
      const r = psql(url.href, SEARCH_PATH + sql);
      const planned = Number(/^1\.\.(\d+)$/m.exec(r.out)?.[1] ?? 0);
      const passed = (r.out.match(/^ok \d+/gm) ?? []).length;
      const bad = r.out.match(/^not ok .*$/gm) ?? [];
      // psql exits 0 when an assertion fails, and a short run is a failure too: count, don't trust the exit code.
      if (!r.ok || bad.length || planned === 0 || passed !== planned) {
        problem = `${f}: ${passed}/${planned} passed\n${bad.join("\n")}${r.ok ? "" : `\n${r.out.slice(-2000)}`}`;
        break;
      }
      console.log(`${f}: ${passed}/${planned} passed`);
    }
  }
} finally {
  psql(admin.href, `drop database if exists ${name} with (force);`);
}
if (problem) fail(problem);
