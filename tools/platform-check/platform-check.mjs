#!/usr/bin/env node
/**
 * platform-check: reads Supabase, Vercel and Cloudflare settings through their official management APIs
 * and checks them against the playbook. Closes the gap where the code is right but a dashboard toggle
 * is wrong. Read-only (GET requests only, enforced in lib/http.mjs). No dependencies; Node 22+.
 *
 *   node tools/platform-check/platform-check.mjs [supabase] [vercel] [cloudflare] [--json] [--sarif FILE] [--strict]
 *
 * Credentials come only from environment variables; a provider with none of its variables set is
 * skipped and every one of its checks is reported as unknown (never pass):
 *   supabase    SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF
 *   vercel      VERCEL_TOKEN, VERCEL_PROJECT_ID, optional VERCEL_TEAM_ID
 *   cloudflare  CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID, optional CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_WORKER_NAME
 *
 * Exit codes: 0 no check failed, 1 a check failed (or, with --strict, a check is unknown),
 * 2 configuration error (bad arguments, half-set or malformed credentials).
 * See docs/25-platform-and-runtime-checks.md.
 */
import { realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cloudflare } from "./lib/providers/cloudflare.mjs";
import { supabase } from "./lib/providers/supabase.mjs";
import { vercel } from "./lib/providers/vercel.mjs";
import { redact } from "./lib/http.mjs";
import { summarize, toJson, toSarif, toTable } from "./lib/report.mjs";
import { ConfigError, runProvider } from "./lib/run.mjs";

export const PROVIDERS = { supabase, vercel, cloudflare };

const USAGE = `usage: platform-check.mjs [supabase] [vercel] [cloudflare] [--json] [--sarif FILE] [--strict]
  no provider named: run all three
  --json         print results as JSON instead of a table
  --sarif FILE   also write SARIF 2.1.0 to FILE (for github/codeql-action/upload-sarif)
  --strict       exit 1 when any check is unknown, not only when one fails`;

export function parseArgs(argv) {
  const opts = { providers: [], json: false, sarif: null, strict: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") opts.json = true;
    else if (a === "--strict") opts.strict = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--sarif") {
      const f = argv[++i];
      if (!f || f.startsWith("--")) throw new ConfigError("--sarif needs a file name");
      opts.sarif = f;
    } else if (Object.hasOwn(PROVIDERS, a)) {
      if (!opts.providers.includes(a)) opts.providers.push(a);
    } else throw new ConfigError(`unknown argument: ${a}`);
  }
  if (opts.providers.length === 0) opts.providers = Object.keys(PROVIDERS);
  return opts;
}

/** All secret values in env, so nothing printed can contain one even by accident. */
function secretsIn(env) {
  return ["SUPABASE_ACCESS_TOKEN", "VERCEL_TOKEN", "CLOUDFLARE_API_TOKEN"].map((k) => env[k]).filter(Boolean);
}

/**
 * Runs the CLI. Returns { code, stdout, stderr } instead of printing, so tests can call it directly.
 * @param {string[]} argv
 * @param {{ env?: object, fetchImpl?: Function, writeFile?: Function }} [io]
 */
export async function main(argv, { env = process.env, fetchImpl = globalThis.fetch, writeFile = writeFileSync } = {}) {
  const secrets = secretsIn(env);
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    return { code: 2, stdout: "", stderr: `${redact(e.message, secrets)}\n${USAGE}\n` };
  }
  if (opts.help) return { code: 0, stdout: `${USAGE}\n`, stderr: "" };

  const results = [];
  try {
    for (const name of opts.providers) results.push(...(await runProvider(PROVIDERS[name], env, fetchImpl)));
  } catch (e) {
    const code = e instanceof ConfigError ? 2 : 1;
    return { code, stdout: "", stderr: `platform-check: ${redact(e.message, secrets)}\n` };
  }

  const s = summarize(results);
  const meta = { providers: opts.providers };
  const stdout = redact(opts.json ? toJson(results, meta) : toTable(results), secrets);
  if (opts.sarif) writeFile(opts.sarif, redact(toSarif(results), secrets));
  const code = s.fail > 0 || (opts.strict && s.unknown > 0) ? 1 : 0;
  return { code, stdout: `${stdout}\n`, stderr: "" };
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const { code, stdout, stderr } = await main(process.argv.slice(2));
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  process.exitCode = code;
}
