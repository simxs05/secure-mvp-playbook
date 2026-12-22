#!/usr/bin/env node
/**
 * runtime-canary: black-box probes against a deployed copy of the example Worker (or any app that
 * follows the playbook), to confirm the controls the tests prove in code are also what users get.
 *
 *   CANARY_BASE_URL=https://app.example.com node tools/runtime-canary/canary.mjs [--json] [--skip id,id]
 *
 * Every request is read-only or explicitly harmless (SAFE_REQUESTS below, enforced by assertSafe):
 *   GET  /healthz, a random unknown path and one decoy path (/.env)
 *   POST /api/webhooks/email   with no signature and a body that changes nothing even if accepted
 *   POST /api/admin/logout     cross-site, with no session cookie, so there is nothing to log out
 *   TRACE /                    to confirm the method is refused
 * No credentials are used and no session is created. The decoy path raises a honeypot alert in the
 * example Worker by design (chapter 22): skip it with --skip canary.honeypot-404 if that is noise.
 *
 * Exit codes: 0 nothing failed, 1 a probe failed (or, with --strict, was unknown), 2 configuration error.
 * See docs/25-platform-and-runtime-checks.md.
 */
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFAULT_PATHS = Object.freeze({
  health: "/healthz",
  webhook: "/api/webhooks/email",
  csrf: "/api/admin/logout",
  honeypot: "/.env",
});

const TIMEOUT_MS = 10_000;
const HSTS_MIN = 15_552_000; // 180 days

export class ConfigError extends Error {}
export class UnsafeRequest extends Error {}

/** The complete list of requests the canary may send. Anything else throws before it leaves the process. */
export function safeRequests(paths) {
  return [
    { method: "GET", path: "*" },
    { method: "TRACE", path: "/" },
    { method: "POST", path: paths.webhook },
    { method: "POST", path: paths.csrf },
  ];
}

export function assertSafe(method, path, paths) {
  const ok = safeRequests(paths).some((r) => r.method === method && (r.path === "*" || r.path === path));
  if (!ok) throw new UnsafeRequest(`runtime-canary refuses ${method} ${path}: not in the list of harmless requests`);
}

const isLoopback = (h) => h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";

export function parseBaseUrl(raw) {
  if (!raw) throw new ConfigError("set CANARY_BASE_URL (or pass --base-url)");
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new ConfigError("CANARY_BASE_URL is not a valid URL");
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLoopback(u.hostname))) {
    throw new ConfigError("CANARY_BASE_URL must be https (plain http is accepted only for localhost)");
  }
  if (u.username || u.password) throw new ConfigError("CANARY_BASE_URL must not contain credentials");
  return new URL(u.origin);
}

/** One HTTP request with node:http(s), so TRACE works (fetch refuses that method). Never follows redirects. */
export async function send(base, method, path, { headers = {}, body = null } = {}, paths = DEFAULT_PATHS) {
  assertSafe(method, path, paths);
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new UnsafeRequest("refusing a path that points at another origin");
  const req = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const r = req(
      url,
      {
        method,
        headers: { "User-Agent": "secure-mvp-playbook-runtime-canary", ...headers, ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on("data", (c) => {
          size += c.length;
          if (size <= 65_536) chunks.push(c);
        });
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    r.on("timeout", () => r.destroy(new Error(`${method} ${path} timed out`)));
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}

// ---------- header analysis (pure functions, unit-tested) ----------

export function parseCsp(header) {
  const out = {};
  for (const part of String(header ?? "").split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name && !(name.toLowerCase() in out)) out[name.toLowerCase()] = values;
  }
  return out;
}

/** Problems with the effective script policy: script-src, or default-src when script-src is absent. */
export function scriptSrcProblems(cspHeader) {
  if (!cspHeader) return ["no Content-Security-Policy header"];
  const csp = parseCsp(cspHeader);
  const src = csp["script-src"] ?? csp["default-src"];
  if (!src) return ["neither script-src nor default-src is set"];
  return src.filter((v) => ["'unsafe-inline'", "'unsafe-eval'"].includes(v.toLowerCase())).map((v) => `script policy allows ${v}`);
}

export function hstsMaxAge(header) {
  const m = String(header ?? "").match(/max-age\s*=\s*"?(\d+)"?/i);
  return m ? Number(m[1]) : null;
}

/** Problems with one Set-Cookie header against the playbook's session cookie rules (chapter 04). */
export function cookieProblems(setCookie) {
  const [pair, ...attrs] = setCookie.split(";").map((s) => s.trim());
  const name = pair.split("=")[0];
  const has = (a) => attrs.some((x) => x.toLowerCase() === a || x.toLowerCase().startsWith(`${a}=`));
  const problems = [];
  if (!name.startsWith("__Host-")) problems.push("no __Host- prefix");
  if (!has("secure")) problems.push("no Secure");
  if (!has("httponly")) problems.push("no HttpOnly");
  if (!has("samesite")) problems.push("no SameSite");
  if (attrs.some((x) => /^samesite=none$/i.test(x))) problems.push("SameSite=None");
  if (has("domain")) problems.push("has Domain");
  return problems.length ? `${name}: ${problems.join(", ")}` : null;
}

const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// ---------- probes ----------

export const CHECKS = Object.freeze([
  // security-guard: allow csp-unsafe-script -- the title names what the probe forbids, it sets no policy
  { id: "canary.csp-script-src", severity: "high", title: "CSP script policy has no 'unsafe-inline' or 'unsafe-eval'", chapter: "docs/05-csrf-and-headers.md" },
  { id: "canary.csp-frame-ancestors", severity: "medium", title: "CSP sets frame-ancestors", chapter: "docs/05-csrf-and-headers.md" },
  { id: "canary.hsts", severity: "high", title: "Strict-Transport-Security with max-age of at least 180 days", chapter: "docs/05-csrf-and-headers.md" },
  { id: "canary.nosniff", severity: "medium", title: "X-Content-Type-Options: nosniff", chapter: "docs/05-csrf-and-headers.md" },
  { id: "canary.no-version-leak", severity: "low", title: "No Server version or X-Powered-By header", chapter: "docs/05-csrf-and-headers.md" },
  { id: "canary.cookies", severity: "high", title: "Cookies are __Host-, Secure, HttpOnly and SameSite", chapter: "docs/04-sessions-and-login.md" },
  { id: "canary.webhook-unsigned-rejected", severity: "high", title: "An unsigned webhook is rejected (400/401/403)", chapter: "docs/08-webhooks.md" },
  { id: "canary.cross-site-post-rejected", severity: "high", title: "A cross-site POST to a protected route is rejected (401/403)", chapter: "docs/05-csrf-and-headers.md" },
  { id: "canary.honeypot-404", severity: "low", title: "A decoy path looks exactly like any unknown path (404)", chapter: "docs/22-advanced-techniques.md" },
  { id: "canary.healthz-minimal", severity: "medium", title: "/healthz returns only {ok, db}", chapter: "docs/13-monitoring-and-incidents.md" },
  { id: "canary.trace-disabled", severity: "low", title: "TRACE is not allowed", chapter: "docs/05-csrf-and-headers.md" },
]);

const META = Object.fromEntries(CHECKS.map((c) => [c.id, c]));
const res = (id, status, actual) => ({ ...META[id], status, actual: String(actual) });

function jsonOrNull(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Runs every probe and returns one result per check.
 * @param {URL} base
 * @param {{ paths?: object, skip?: string[], ignoreCookies?: string[] }} [opts]
 */
export async function runCanary(base, { paths = DEFAULT_PATHS, skip = [], ignoreCookies = [] } = {}) {
  const results = [];
  const get = (path) => send(base, "GET", path, {}, paths);
  const errorText = (e) => String(e?.message ?? e).slice(0, 200);

  let health = null;
  let notFound = null;
  const notFoundPath = `/canary-${randomBytes(6).toString("hex")}`;
  try {
    health = await get(paths.health);
  } catch (e) {
    health = { error: errorText(e) };
  }
  try {
    notFound = await get(notFoundPath);
  } catch (e) {
    notFound = { error: errorText(e) };
  }
  const responses = [
    [paths.health, health],
    ["<unknown path>", notFound],
  ].filter(([, r]) => !r.error);
  const unreachable = responses.length === 0 ? `could not reach ${base.origin}: ${health.error}` : null;

  // Header checks: every probed GET response must carry them.
  const eachResponse = (id, fn) => {
    if (unreachable) return results.push(res(id, "unknown", unreachable));
    const problems = responses.flatMap(([p, r]) => asList(fn(r)).map((x) => `${p}: ${x}`));
    results.push(res(id, problems.length ? "fail" : "pass", problems.length ? problems.join("; ") : `ok on ${responses.length} response(s)`));
  };
  eachResponse("canary.csp-script-src", (r) => scriptSrcProblems(r.headers["content-security-policy"]));
  eachResponse("canary.csp-frame-ancestors", (r) =>
    "frame-ancestors" in parseCsp(r.headers["content-security-policy"]) ? [] : ["no frame-ancestors directive"],
  );
  eachResponse("canary.hsts", (r) => {
    const age = hstsMaxAge(r.headers["strict-transport-security"]);
    return age === null ? ["no Strict-Transport-Security"] : age < HSTS_MIN ? [`max-age=${age}`] : [];
  });
  eachResponse("canary.nosniff", (r) => (String(r.headers["x-content-type-options"] ?? "").toLowerCase() === "nosniff" ? [] : ["missing nosniff"]));

  // Each later probe's responses are collected so the version and cookie checks see everything.
  const all = [...responses.map(([, r]) => r)];

  // Unsigned webhook.
  if (!skip.includes("canary.webhook-unsigned-rejected")) {
    try {
      const r = await send(base, "POST", paths.webhook, { headers: { "Content-Type": "application/json" }, body: '{"type":"canary.probe"}' }, paths);
      all.push(r);
      const s = r.status;
      results.push(
        res(
          "canary.webhook-unsigned-rejected",
          [400, 401, 403].includes(s) ? "pass" : s === 404 || s === 405 ? "unknown" : "fail",
          s === 404 || s === 405 ? `${s}: route not found here; pass --webhook-path` : `status ${s}`,
        ),
      );
    } catch (e) {
      results.push(res("canary.webhook-unsigned-rejected", "unknown", errorText(e)));
    }
  }

  // Cross-site POST, no session: the browser headers a cross-site form post would carry.
  if (!skip.includes("canary.cross-site-post-rejected")) {
    try {
      const r = await send(
        base,
        "POST",
        paths.csrf,
        {
          headers: { Origin: "https://canary.invalid", "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Content-Type": "application/x-www-form-urlencoded" },
          body: "canary=1",
        },
        paths,
      );
      all.push(r);
      const s = r.status;
      results.push(
        res(
          "canary.cross-site-post-rejected",
          s === 401 || s === 403 ? "pass" : s === 404 || s === 405 ? "unknown" : "fail",
          s === 404 || s === 405 ? `${s}: route not found here; pass --csrf-path` : `status ${s}${s === 401 ? " (no session, so the CSRF layer itself was not reached)" : ""}`,
        ),
      );
    } catch (e) {
      results.push(res("canary.cross-site-post-rejected", "unknown", errorText(e)));
    }
  }

  // Honeypot: same status, content type and body as an unknown path.
  if (!skip.includes("canary.honeypot-404")) {
    if (notFound.error) results.push(res("canary.honeypot-404", "unknown", notFound.error));
    else {
      try {
        const r = await get(paths.honeypot);
        all.push(r);
        const sameBody = JSON.stringify(jsonOrNull(r.body) ?? r.body) === JSON.stringify(jsonOrNull(notFound.body) ?? notFound.body);
        const ok = r.status === 404 && notFound.status === 404 && sameBody && r.headers["content-type"] === notFound.headers["content-type"];
        results.push(res("canary.honeypot-404", ok ? "pass" : "fail", `decoy ${r.status}, unknown path ${notFound.status}, same body: ${sameBody}`));
      } catch (e) {
        results.push(res("canary.honeypot-404", "unknown", errorText(e)));
      }
    }
  }

  // /healthz: only ok and db.
  if (!skip.includes("canary.healthz-minimal")) {
    if (health.error) results.push(res("canary.healthz-minimal", "unknown", health.error));
    else {
      const body = jsonOrNull(health.body);
      const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : null;
      const extra = keys ? keys.filter((k) => k !== "ok" && k !== "db") : null;
      const ok =
        [200, 503].includes(health.status) && keys && extra.length === 0 && typeof body.ok === "boolean" && (body.db === undefined || ["ok", "error"].includes(body.db));
      results.push(
        res("canary.healthz-minimal", ok ? "pass" : "fail", keys ? `status ${health.status}, keys ${JSON.stringify(keys)}` : `status ${health.status}, body is not a JSON object`),
      );
    }
  }

  // TRACE must not be echoed back.
  if (!skip.includes("canary.trace-disabled")) {
    try {
      const r = await send(base, "TRACE", "/", { headers: { "X-Canary-Trace": "canary-marker" } }, paths);
      all.push(r);
      const echoed = r.body.includes("canary-marker");
      const ok = (r.status < 200 || r.status >= 300) && !echoed;
      results.push(res("canary.trace-disabled", ok ? "pass" : "fail", `status ${r.status}${echoed ? ", request echoed" : ""}`));
    } catch (e) {
      results.push(res("canary.trace-disabled", "unknown", errorText(e)));
    }
  }

  // Version leaks and cookies across every response seen.
  if (unreachable) {
    results.push(res("canary.no-version-leak", "unknown", unreachable), res("canary.cookies", "unknown", unreachable));
  } else {
    const leaks = new Set();
    for (const r of all) {
      const server = String(r.headers.server ?? "");
      if (/\d/.test(server) || server.includes("/")) leaks.add(`Server: ${server}`);
      if (r.headers["x-powered-by"]) leaks.add(`X-Powered-By: ${r.headers["x-powered-by"]}`);
      if (r.headers["x-aspnet-version"]) leaks.add(`X-AspNet-Version: ${r.headers["x-aspnet-version"]}`);
    }
    results.push(res("canary.no-version-leak", leaks.size ? "fail" : "pass", leaks.size ? [...leaks].join("; ") : "none"));

    const cookies = all.flatMap((r) => asList(r.headers["set-cookie"])).filter((c) => !ignoreCookies.includes(c.split("=")[0].trim()));
    if (cookies.length === 0) {
      results.push(res("canary.cookies", "unknown", "no Set-Cookie on the probed routes (the session cookie needs a sign-in, which the canary does not do)"));
    } else {
      const problems = [...new Set(cookies.map(cookieProblems).filter(Boolean))];
      results.push(res("canary.cookies", problems.length ? "fail" : "pass", problems.length ? problems.join("; ") : `${cookies.length} cookie(s) ok`));
    }
  }

  const order = CHECKS.map((c) => c.id);
  return results.filter((r) => !skip.includes(r.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

// ---------- CLI ----------

const USAGE = `usage: CANARY_BASE_URL=https://app.example.com canary.mjs [--json] [--strict] [--skip id,id]
  [--base-url URL] [--webhook-path P] [--csrf-path P] [--health-path P] [--honeypot-path P] [--ignore-cookie NAME]`;

export function parseArgs(argv, env = {}) {
  const opts = { base: env.CANARY_BASE_URL, json: false, strict: false, skip: [], ignoreCookies: [], paths: { ...DEFAULT_PATHS }, help: false };
  const value = (i, flag) => {
    const v = argv[i];
    if (!v || v.startsWith("--")) throw new ConfigError(`${flag} needs a value`);
    return v;
  };
  const pathFlags = { "--webhook-path": "webhook", "--csrf-path": "csrf", "--health-path": "health", "--honeypot-path": "honeypot" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") opts.json = true;
    else if (a === "--strict") opts.strict = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--base-url") opts.base = value(++i, a);
    else if (a === "--skip") opts.skip.push(...value(++i, a).split(",").map((s) => s.trim()).filter(Boolean));
    else if (a === "--ignore-cookie") opts.ignoreCookies.push(value(++i, a));
    else if (a in pathFlags) {
      const p = value(++i, a);
      if (!/^\/[A-Za-z0-9._~\-/]*$/.test(p)) throw new ConfigError(`${a} must be a path starting with /`);
      opts.paths[pathFlags[a]] = p;
    } else throw new ConfigError(`unknown argument: ${a}`);
  }
  for (const id of opts.skip) if (!META[id]) throw new ConfigError(`unknown check id in --skip: ${id}`);
  return opts;
}

export function toTable(results) {
  const lines = results.map((r) => `${r.status.toUpperCase().padEnd(8)} ${r.severity.padEnd(7)} ${r.id.padEnd(34)} ${r.actual}`);
  const n = (s) => results.filter((r) => r.status === s).length;
  lines.push("", `${n("pass")} pass, ${n("fail")} fail, ${n("unknown")} unknown (unknown is never a pass)`);
  return lines.join("\n");
}

export async function main(argv, { env = process.env } = {}) {
  let opts;
  let base;
  try {
    opts = parseArgs(argv, env);
    if (opts.help) return { code: 0, stdout: `${USAGE}\n`, stderr: "" };
    base = parseBaseUrl(opts.base);
  } catch (e) {
    if (e instanceof ConfigError) return { code: 2, stdout: "", stderr: `runtime-canary: ${e.message}\n${USAGE}\n` };
    throw e;
  }
  const results = await runCanary(base, opts);
  const fail = results.some((r) => r.status === "fail");
  const unknown = results.some((r) => r.status === "unknown");
  const stdout = opts.json ? JSON.stringify({ tool: "runtime-canary", target: base.origin, generatedAt: new Date().toISOString(), results }, null, 2) : toTable(results);
  return { code: fail || (opts.strict && unknown) ? 1 : 0, stdout: `${stdout}\n`, stderr: "" };
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const { code, stdout, stderr } = await main(process.argv.slice(2));
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  process.exitCode = code;
}
