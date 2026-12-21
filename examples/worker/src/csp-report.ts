/**
 * CSP violation reports (chapter 22).
 *
 * Browsers POST a report when a page breaks its Content-Security-Policy. That tells you about an
 * injected script, a compromised third party, or a policy that blocks your own code, before users do.
 * The endpoint is public and unauthenticated by design, so it is built to be boring to abuse:
 *  - body size limit (413 above 8 KB), at most 10 reports per request;
 *  - only trimmed fields are stored: directive, the blocked URL's origin, the document's path;
 *    no query strings (tokens, emails), no IPs, no user agents;
 *  - a daily cap on stored rows, enforced in the same statement as the insert, so a flood can't fill D1.
 * Accepts the older `application/csp-report` (report-uri) and the Reporting API
 * `application/reports+json` (report-to) formats.
 */
import type { Env } from "./env";

export const MAX_REPORT_BYTES = 8 * 1024;
export const DAILY_CAP = 1000;
const MAX_PER_REQUEST = 10;

export interface CspRecord {
  directive: string;
  blocked: string;
  path: string;
  disposition: string;
}

/** Keywords browsers send instead of a URL ("inline", "eval", "self", "data"...). */
const KEYWORD = /^[a-z-]{1,20}$/;

function blockedOrigin(value: unknown): string {
  const v = String(value ?? "").trim();
  if (!v) return "none";
  if (KEYWORD.test(v)) return v;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" || u.protocol === "wss:" ? u.origin : u.protocol.replace(/:$/, "");
  } catch {
    return "invalid";
  }
}

function documentPath(value: unknown): string {
  try {
    return new URL(String(value ?? "")).pathname.slice(0, 200);
  } catch {
    return "unknown";
  }
}

function directive(value: unknown): string {
  const d = String(value ?? "").trim().split(/\s+/)[0].toLowerCase();
  return /^[a-z-]{1,40}$/.test(d) ? d : "unknown";
}

function trim(r: Record<string, unknown>): CspRecord {
  return {
    directive: directive(r.effectiveDirective ?? r["effective-directive"] ?? r["violated-directive"] ?? r.violatedDirective),
    blocked: blockedOrigin(r.blockedURL ?? r["blocked-uri"]),
    path: documentPath(r.documentURL ?? r["document-uri"]),
    disposition: r.disposition === "report" ? "report" : "enforce",
  };
}

/** Parses either format into trimmed records. Returns null if the body isn't a CSP report. */
export function parseCspReports(contentType: string, text: string): CspRecord[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (contentType.includes("application/csp-report")) {
    const r = (data as { "csp-report"?: Record<string, unknown> })?.["csp-report"];
    return r && typeof r === "object" ? [trim(r)] : null;
  }
  if (contentType.includes("application/reports+json")) {
    if (!Array.isArray(data)) return null;
    return data
      .filter((x) => x && typeof x === "object" && x.type === "csp-violation" && x.body && typeof x.body === "object")
      .slice(0, MAX_PER_REQUEST)
      .map((x) => trim(x.body as Record<string, unknown>));
  }
  return null;
}

/**
 * Stores records unless today's cap is reached. The cap check and the insert are one statement,
 * so parallel requests can't all see "under the cap" and then all insert.
 */
export async function storeCspReports(db: D1Database, records: CspRecord[], cap = DAILY_CAP, now = Date.now()): Promise<number> {
  const day = new Date(now).toISOString().slice(0, 10);
  let stored = 0;
  for (const r of records) {
    const res = await db
      .prepare(
        `INSERT INTO csp_reports (day, at, directive, blocked, path, disposition)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE (SELECT COUNT(*) FROM csp_reports WHERE day = ?1) < ?7`,
      )
      .bind(day, now, r.directive, r.blocked, r.path, r.disposition, cap)
      .run();
    stored += res.meta.changes;
  }
  return stored;
}

/**
 * Reads the body but stops as soon as it passes the limit. Content-Length can be missing (chunked
 * uploads) or wrong, so it is only a fast first check; this is the real one.
 */
async function readLimited(req: Request, limit: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export async function handleCspReport(req: Request, env: Env): Promise<Response> {
  const type = (req.headers.get("Content-Type") ?? "").toLowerCase();
  if (!type.includes("application/csp-report") && !type.includes("application/reports+json")) return new Response(null, { status: 415 });
  if (Number(req.headers.get("Content-Length") ?? "0") > MAX_REPORT_BYTES) return new Response(null, { status: 413 });
  const text = await readLimited(req, MAX_REPORT_BYTES);
  if (text === null) return new Response(null, { status: 413 });

  const records = parseCspReports(type, text);
  if (!records) return new Response(null, { status: 400 });
  await storeCspReports(env.DB, records);
  // Same answer whether stored or capped: a flooder can't tell when the cap is hit.
  return new Response(null, { status: 204 });
}
