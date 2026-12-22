#!/usr/bin/env node
/**
 * Monthly security hygiene issue (docs/operations.md, docs/27-supply-chain.md).
 *
 * Collects what a person would otherwise look up by hand each month, and opens or updates ONE open
 * issue titled "Monthly security hygiene" with a checklist:
 *   - the monthly routine and the secret inventory from docs/operations.md, as checkboxes, with a
 *     reminder to rotate anything older than --max-age-days (it can't know when you last rotated);
 *   - the OpenSSF Scorecard score and the checks scoring below 10 (public API, api.scorecard.dev);
 *   - `npm audit` counts per example, read from the lockfile (no install, no package code runs);
 *   - open Dependabot pull requests (gh);
 *   - the pinned ZAP image digest in dast.yml: how long it has been pinned and whether `stable` moved;
 *   - the hash-pinned atheris version against the latest on PyPI.
 * Anything it can't look up is shown as "unknown", never left out.
 *
 *   node scripts/hygiene-issue.mjs --dry-run [--offline] [--repo owner/name] [--max-age-days 90]
 *   GH_TOKEN=... node scripts/hygiene-issue.mjs --repo owner/name      # creates or edits the issue
 *
 * --dry-run prints the issue body and touches nothing. --offline skips every network call (for local
 * runs and tests). No dependencies; uses git, npm and gh from PATH.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Rebuild a string from a fixed alphabet: every character not in `alphabet` becomes `fallback`.
 * The result holds only characters taken from the constant alphabet, so it is safe to put in a
 * URL path or a report file whatever the input was.
 */
export function onlyChars(s, alphabet, fallback = "") {
  let out = "";
  for (const ch of String(s)) {
    const i = alphabet.indexOf(ch);
    out += i === -1 ? fallback : alphabet[i];
  }
  return out;
}

const OCI_TAG_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.-";

export const TITLE = "Monthly security hygiene";
const DAY_MS = 24 * 60 * 60 * 1000;
const ZAP_RE = /ghcr\.io\/zaproxy\/zaproxy:([\w.-]+)@(sha256:[0-9a-f]{64})/;

/** Splits a Markdown document into sections keyed by heading text. */
function sections(md) {
  const out = [];
  let cur = { heading: "", level: 0, lines: [] };
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) {
      out.push(cur);
      cur = { heading: m[2].trim(), level: m[1].length, lines: [] };
    } else cur.lines.push(line);
  }
  out.push(cur);
  return out;
}

/** Strips Markdown links to their text, so items read well inside an issue. */
function plain(s) {
  return s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
}

/**
 * Reads docs/operations.md: the "Monthly" checklist items, and every inventory table row that has
 * a Name and a Rotate column ({ name, rotate, group }).
 */
export function parseOperations(md) {
  const secs = sections(md);
  const monthly = [];
  const inventory = [];
  let inInventory = false;
  let group = "";
  for (const s of secs) {
    if (s.level === 2) inInventory = /inventory/i.test(s.heading);
    if (s.level === 3 && inInventory) group = plain(s.heading);
    if (s.level === 3 && /^monthly$/i.test(s.heading)) {
      for (const l of s.lines) {
        const m = l.match(/^\s*-\s*\[[ xX]\]\s+(.*)$/);
        if (m) monthly.push(plain(m[1]));
      }
    }
    if (!inInventory) continue;
    let cols = null;
    for (const l of s.lines) {
      if (!l.trim().startsWith("|")) {
        cols = null;
        continue;
      }
      const cells = l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (!cols) {
        cols = { name: cells.findIndex((c) => /^name$/i.test(c)), rotate: cells.findIndex((c) => /^rotate$/i.test(c)) };
        continue;
      }
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (cols.name < 0 || cols.rotate < 0) continue;
      const rotate = plain(cells[cols.rotate] ?? "");
      if (!rotate || /^not a secret/i.test(rotate)) continue;
      inventory.push({ name: plain(cells[cols.name]).replace(/`/g, ""), rotate, group });
    }
  }
  return { monthly, inventory };
}

/** Days between an ISO date and now, rounded down; null when unknown. */
export function daysSince(iso, now) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : Math.floor((now.getTime() - t) / DAY_MS);
}

const esc = (s) => String(s).replace(/[<>]/g, (c) => ({ "<": "&lt;", ">": "&gt;" })[c]);

/** Builds the issue body from collected data. Pure, so it can be tested without a network. */
export function buildBody(data, { now = new Date(), maxAgeDays = 90, repo = null } = {}) {
  const L = [];
  // Absolute links when the repo is known: relative links in issue bodies are easy to get wrong.
  const link = (path) => (repo ? `https://github.com/${repo}/blob/main/${path}` : path);
  const month = now.toISOString().slice(0, 7);
  const unknown = (what, err) => `unknown (${esc(err ?? "not checked")}): ${what}`;
  L.push(`Monthly security hygiene for **${month}**, generated ${now.toISOString().slice(0, 10)} by [\`hygiene.yml\`](${link(".github/workflows/hygiene.yml")}).`);
  L.push("");
  L.push(`Tick each box when done, write the result next to it, and close the issue. Next month the workflow opens a fresh one (or rewrites this one if it is still open). Routine: [docs/operations.md](${link("docs/operations.md")}#2-routine-checks).`);
  L.push("");

  L.push("## Supply chain, looked up for you", "");
  const sc = data.scorecard;
  if (sc && !sc.error) {
    const low = (sc.checks ?? []).filter((c) => typeof c.score === "number" && c.score >= 0 && c.score < 10).sort((a, b) => a.score - b.score);
    L.push(`- [ ] **OpenSSF Scorecard: ${sc.score}/10** (scored ${String(sc.date).slice(0, 10)}). Compare with last month; a drop needs a reason.`);
    for (const c of low) L.push(`  - ${esc(c.name)}: ${c.score}/10, ${esc(c.reason ?? "")}`);
  } else L.push(`- [ ] OpenSSF Scorecard: ${unknown("check https://scorecard.dev by hand", sc?.error)}`);

  const audits = data.audits ?? [];
  if (!audits.length) L.push(`- [ ] npm audit: ${unknown("run npm audit in each example", "no examples found")}`);
  for (const a of audits) {
    if (a.error) {
      L.push(`- [ ] npm audit \`${a.example}\`: ${unknown(`run \`npm audit\` in examples/${a.example}`, a.error)}`);
      continue;
    }
    const v = a.vulnerabilities;
    const bad = v.critical + v.high;
    L.push(`- [ ] npm audit \`${a.example}\`: ${v.total === 0 ? "no known vulnerabilities" : `**${v.critical} critical, ${v.high} high**, ${v.moderate} moderate, ${v.low} low`}${bad ? ": fix or record why not" : ""}`);
  }

  const dp = data.dependabot;
  if (dp && !dp.error) {
    L.push(`- [ ] Open Dependabot pull requests: **${dp.length}**. Merge or close each one with a reason.`);
    for (const p of dp) {
      const age = daysSince(p.createdAt, now);
      L.push(`  - #${p.number} ${esc(p.title)}${age === null ? "" : ` (${age} days old)`}`);
    }
  } else L.push(`- [ ] Open Dependabot pull requests: ${unknown("look at the Pull requests tab", dp?.error)}`);

  const z = data.zap;
  if (z && !z.error) {
    const age = daysSince(z.pinnedSince, now);
    const moved = z.current ? (z.current === z.digest ? "`stable` still points at it" : `**\`${z.tag}\` has moved to \`${z.current.slice(0, 19)}...\`**: update the digest in dast.yml after a green run`) : "current `stable` digest unknown";
    L.push(`- [ ] ZAP image \`${z.tag}@${z.digest.slice(0, 19)}...\` pinned ${age === null ? "since an unknown date" : `${age} days ago`}; ${moved}.`);
  } else L.push(`- [ ] ZAP image digest: ${unknown("read .github/workflows/dast.yml", z?.error)}`);

  const at = data.atheris;
  if (at && !at.error) {
    const age = daysSince(at.pinnedSince, now);
    const latest = at.latest ? (at.latest === at.version ? "the latest release" : `**PyPI has ${at.latest}**${at.latestDate ? ` (${at.latestDate.slice(0, 10)})` : ""}: update the version and hash in requirements-fuzz.txt`) : "latest release unknown";
    L.push(`- [ ] atheris pinned at **${at.version}** by hash${age === null ? "" : ` for ${age} days`}; ${latest}.`);
  } else L.push(`- [ ] atheris pin: ${unknown("read tools/asvs-mapping/requirements-fuzz.txt", at?.error)}`);
  L.push("");

  const ops = data.operations;
  L.push("## Monthly routine (from docs/operations.md)", "");
  if (ops && !ops.error && ops.monthly.length) for (const m of ops.monthly) L.push(`- [ ] ${esc(m)}`);
  else L.push(`- [ ] ${unknown("open docs/operations.md section 2", ops?.error ?? "no Monthly checklist found")}`);
  L.push("");

  L.push("## Secret rotation reminder", "");
  L.push(`This workflow can't see when a secret was last rotated. For each row, check the date in your rotation log: anything past its interval, or older than **${maxAgeDays} days** for API tokens, is due. Runbooks: [docs/operations.md](${link("docs/operations.md")}#1-key-and-secret-inventory).`);
  L.push("");
  if (ops && !ops.error && ops.inventory.length) {
    let g = null;
    for (const r of ops.inventory) {
      if (r.group !== g) {
        g = r.group;
        if (g) L.push(`**${esc(g)}**`, "");
      }
      L.push(`- [ ] \`${esc(r.name)}\`: ${esc(r.rotate)}`);
      const next = ops.inventory[ops.inventory.indexOf(r) + 1];
      if (!next || next.group !== g) L.push("");
    }
  } else L.push(`- [ ] ${unknown("open the inventory in docs/operations.md", ops?.error ?? "no inventory table found")}`, "");

  L.push("---", "", "_Unknown means the lookup failed, not that the item is fine. Fix the cause or check by hand._");
  return `${L.join("\n").replace(/\n{3,}/g, "\n\n")}\n`;
}

/* ---------- collectors (each returns data or { error }) ---------- */

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], ...opts });
}

/** ISO date of the last commit that added or removed `needle` in `file`; null without history. */
function pinnedSince(root, needle, file) {
  try {
    return run("git", ["log", "-1", "--format=%cI", `-S${needle}`, "--", file], { cwd: root }).trim() || null;
  } catch {
    return null;
  }
}

async function getJson(fetchImpl, url, headers = {}) {
  const res = await fetchImpl(url, { headers: { accept: "application/json", ...headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

export async function collect({ root, repo, offline, fetchImpl = fetch, exec = run }) {
  const data = {};
  const opsPath = join(root, "docs", "operations.md");
  data.operations = existsSync(opsPath) ? parseOperations(readFileSync(opsPath, "utf8")) : { error: "docs/operations.md not found" };

  data.audits = [];
  const ex = join(root, "examples");
  for (const d of existsSync(ex) ? readdirSync(ex, { withFileTypes: true }) : []) {
    if (!d.isDirectory() || !existsSync(join(ex, d.name, "package-lock.json"))) continue;
    if (offline) {
      data.audits.push({ example: d.name, error: "offline" });
      continue;
    }
    // npm audit exits 1 when it finds something; the JSON report is on stdout either way.
    let out;
    try {
      out = exec("npm", ["audit", "--json", "--package-lock-only"], { cwd: join(ex, d.name) });
    } catch (e) {
      out = e.stdout;
    }
    try {
      const v = JSON.parse(out).metadata.vulnerabilities;
      data.audits.push({ example: d.name, vulnerabilities: v });
    } catch (e) {
      data.audits.push({ example: d.name, error: `npm audit gave no report (${e.message})` });
    }
  }

  const dast = join(root, ".github", "workflows", "dast.yml");
  const zm = existsSync(dast) ? readFileSync(dast, "utf8").match(ZAP_RE) : null;
  if (!zm) data.zap = { error: "no pinned ghcr.io/zaproxy/zaproxy image in dast.yml" };
  else {
    data.zap = { tag: zm[1], digest: zm[2], pinnedSince: pinnedSince(root, zm[2], ".github/workflows/dast.yml"), current: null };
    const tag = zm[1];
    if (!offline && !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(tag)) data.zap.error = "zap tag is not a valid OCI tag; not queried";
    else if (!offline) {
      try {
        // Anonymous pull token, then HEAD the tag: the registry returns the digest it points at (OCI distribution spec).
        const { token } = await getJson(fetchImpl, "https://ghcr.io/token?scope=repository:zaproxy/zaproxy:pull");
        const res = await fetchImpl(`https://ghcr.io/v2/zaproxy/zaproxy/manifests/${onlyChars(tag, OCI_TAG_CHARS)}`, {
          method: "HEAD",
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json",
          },
        });
        data.zap.current = res.ok ? res.headers.get("docker-content-digest") : null;
      } catch {
        data.zap.current = null;
      }
    }
  }

  const req = join(root, "tools", "asvs-mapping", "requirements-fuzz.txt");
  const am = existsSync(req) ? readFileSync(req, "utf8").match(/^atheris==(\S+)/m) : null;
  if (!am) data.atheris = { error: "no atheris pin in tools/asvs-mapping/requirements-fuzz.txt" };
  else {
    data.atheris = { version: am[1], pinnedSince: pinnedSince(root, `atheris==${am[1]}`, "tools/asvs-mapping/requirements-fuzz.txt"), latest: null };
    if (!offline) {
      try {
        const j = await getJson(fetchImpl, "https://pypi.org/pypi/atheris/json");
        data.atheris.latest = j.info.version;
        data.atheris.latestDate = j.releases?.[j.info.version]?.[0]?.upload_time_iso_8601 ?? null;
      } catch {
        /* stays unknown */
      }
    }
  }

  if (offline) {
    data.scorecard = { error: "offline" };
    data.dependabot = { error: "offline" };
  } else {
    try {
      data.scorecard = await getJson(fetchImpl, `https://api.scorecard.dev/projects/github.com/${repo}`);
    } catch (e) {
      data.scorecard = { error: e.message };
    }
    try {
      data.dependabot = JSON.parse(
        exec("gh", ["pr", "list", "--repo", repo, "--app", "dependabot", "--state", "open", "--limit", "100", "--json", "number,title,url,createdAt"]),
      );
    } catch (e) {
      data.dependabot = { error: `gh pr list failed (${String(e.stderr || e.message).trim().split("\n")[0]})` };
    }
  }
  return data;
}

/** Finds the open issue with exactly TITLE, then edits it, or creates one. Returns a message. */
export function upsertIssue({ repo, body, exec = run }) {
  const dir = mkdtempSync(join(tmpdir(), "hygiene-"));
  const file = join(dir, "body.md");
  try {
    writeFileSync(file, body);
    const list = JSON.parse(exec("gh", ["issue", "list", "--repo", repo, "--state", "open", "--search", `"${TITLE}" in:title`, "--limit", "50", "--json", "number,title"]));
    const existing = list.filter((i) => i.title === TITLE).sort((a, b) => a.number - b.number)[0];
    if (existing) {
      exec("gh", ["issue", "edit", String(existing.number), "--repo", repo, "--body-file", file]);
      return `updated issue #${existing.number}`;
    }
    const url = exec("gh", ["issue", "create", "--repo", repo, "--title", TITLE, "--body-file", file]).trim();
    return `created ${url}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function parseArgs(argv, env = process.env) {
  const opts = { root: process.cwd(), dryRun: false, offline: false, repo: env.GITHUB_REPOSITORY ?? null, maxAgeDays: 90, now: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--offline") opts.offline = true;
    else if (a === "--root") opts.root = resolve(val());
    else if (a === "--repo") opts.repo = val();
    else if (a === "--max-age-days") opts.maxAgeDays = Number(val());
    else if (a === "--now") opts.now = new Date(val());
    else throw new Error(`unknown argument ${a}`);
  }
  if (!Number.isInteger(opts.maxAgeDays) || opts.maxAgeDays < 1) throw new Error("--max-age-days must be a positive whole number");
  if (opts.repo !== null && !/^[\w.-]+\/[\w.-]+$/.test(opts.repo)) throw new Error(`--repo must be owner/name, got ${opts.repo}`);
  if (!opts.repo && !(opts.dryRun && opts.offline)) throw new Error("--repo owner/name is required (or set GITHUB_REPOSITORY)");
  return opts;
}

export async function main(argv = process.argv.slice(2), { log = console.log, error = console.error, fetchImpl = fetch, exec = run, env = process.env } = {}) {
  let opts;
  try {
    opts = parseArgs(argv, env);
  } catch (e) {
    error(`hygiene-issue: ${e.message}`);
    return 2;
  }
  const now = opts.now ?? new Date();
  const data = await collect({ root: opts.root, repo: opts.repo, offline: opts.offline, fetchImpl, exec });
  const body = buildBody(data, { now, maxAgeDays: opts.maxAgeDays, repo: opts.repo });
  if (opts.dryRun) {
    log(body);
    return 0;
  }
  try {
    log(`hygiene-issue: ${upsertIssue({ repo: opts.repo, body, exec })}`);
  } catch (e) {
    error(`hygiene-issue: could not write the issue: ${String(e.stderr || e.message).trim()}`);
    return 1;
  }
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
  main().then((code) => {
    process.exitCode = code;
  });
}
