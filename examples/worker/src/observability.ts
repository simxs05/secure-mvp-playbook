/**
 * Monitoring in code (chapter 13): structured logs that redact by default, alerts with a cooldown,
 * an error-spike counter and a health check.
 *
 *  - log(event, fields)        one JSON line per event. Every field goes through redact() first, so a
 *                              careless `log("x", { req: headers })` still can't leak a cookie or a token.
 *  - alert(env, kind, detail)  posts a Slack-compatible {text} body to ALERT_WEBHOOK_URL, signed like
 *                              Standard Webhooks when ALERT_WEBHOOK_SECRET is set. At most one alert per
 *                              kind per cooldown, enforced atomically in D1, so a flood sends one message
 *                              and counts the rest. Never throws: monitoring must not break the request.
 *  - recordServerError(env)    counts 5xx per minute in D1 and raises "error_spike" when the last five
 *                              minutes pass ERROR_SPIKE_THRESHOLD.
 *  - healthCheck(db)           {ok, db} and nothing else: no version, no stack, no error text.
 *  - runScheduledChecks(env)   cron job: verifies the audit hash chain (new rows every 30 minutes, the whole
 *                              chain daily) and alerts if it is broken or if the check itself fails.
 */
import { verifyAuditChainFrom } from "./audit-log";
import type { Env } from "./env";
import { signWebhook } from "./webhook-verify";

export type AlertKind = "honeypot" | "canary_key" | "cost_cap" | "error_spike" | "audit_chain_broken" | "audit_check_failed";

export const ALERT_COOLDOWN_MS = 15 * 60 * 1000;
/** After a failed delivery the kind may be retried this soon, instead of staying muted for the whole cooldown. */
export const ALERT_RETRY_AFTER_FAILURE_MS = 60 * 1000;
export const ERROR_WINDOW_MINUTES = 5;
export const DEFAULT_ERROR_SPIKE_THRESHOLD = 20;
const MAX_STRING = 500;
const MAX_DEPTH = 5;

// ---------- Redaction ----------

/** Field names whose value is dropped whole, whatever it looks like. Matched per word: "apiKey", "x-api-key", "session_id". */
const SENSITIVE_WORDS = new Set([
  "password", "passwd", "pass", "secret", "token", "key", "apikey", "cookie", "cookies", "authorization", "auth",
  "session", "sid", "csrf", "signature", "sig", "jwt", "bearer", "credential", "credentials", "otp", "pin",
  "email", "mail", "ip", "phone",
]);

function words(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function isSensitiveKey(name: string): boolean {
  const w = words(name);
  return w.some((x) => SENSITIVE_WORDS.has(x)) || SENSITIVE_WORDS.has(w.join(""));
}

const IPV6_CANDIDATE = /(?<![0-9A-Za-z:])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?![0-9A-Za-z:])/g;

/** Value patterns, applied in order. Each one replaces a secret or an identifier with a fixed marker. */
const PATTERNS: [RegExp, string | ((m: string, ...g: string[]) => string)][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[private-key]"],
  [/\b(Bearer|Basic)\s+[^\s,;"']+/gi, "$1 [redacted]"],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, "[jwt]"],
  [/\b(?:whsec|sk_live|sk_test|rk_live|rk_test|pk_live|ck|ghp|gho|github_pat|xox[abprs])_[A-Za-z0-9+/=_-]{8,}/g, "[secret]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[secret]"],
  // key=value pairs in query strings, cookies and headers: keep the name, drop the value.
  [/([A-Za-z0-9_-]*(?:token|secret|password|passwd|session|sid|csrf|key|sig|signature|code|auth)[A-Za-z0-9_-]*)=([^\s&;,"']+)/gi, "$1=[redacted]"],
  // Local part: every character RFC 5322 allows unquoted (found by the property test: "!@a.aa" used to slip through).
  [/[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g, "[email]"],
  [/(?<![0-9.])(?:\d{1,3}\.){3}\d{1,3}(?![0-9.])/g, "[ip]"],
  // IPv6: at least three groups or a "::", so clock times like 12:30:45 survive.
  [IPV6_CANDIDATE, (m) => ((m.includes("::") || m.split(":").length >= 4) && /[0-9a-f]/i.test(m) ? "[ip]" : m)],
  [/\b[0-9a-fA-F]{32,}\b/g, "[hex]"],
  // Long base64/base64url runs with mixed case and a digit: random tokens and keys, not words or paths.
  [/[A-Za-z0-9+/_-]{32,}={0,2}/g, (m) => (/[0-9]/.test(m) && /[a-z]/.test(m) && /[A-Z]/.test(m) && !m.includes("//") ? "[b64]" : m)],
];

export function redactString(input: string): string {
  let s = input.length > MAX_STRING * 4 ? input.slice(0, MAX_STRING * 4) : input;
  for (const [re, rep] of PATTERNS) s = s.replace(re, rep as string);
  return s.length > MAX_STRING ? s.slice(0, MAX_STRING) + "…" : s;
}

/**
 * Returns a copy of `value` that is safe to log: sensitive field names are dropped whole, strings are
 * scrubbed of emails, IPs, tokens, keys and long random-looking runs. Pure: no I/O, never throws.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (depth >= MAX_DEPTH) return "[depth]";
  if (value instanceof Error) return { name: value.name, message: redactString(value.message) };
  if (value instanceof Headers) return redact(Object.fromEntries(value), depth);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
      out[k] = isSensitiveKey(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return `[${typeof value}]`;
}

// ---------- Structured logs ----------

export type LogLevel = "info" | "warn" | "error";

/** Writes one JSON line (Workers Logs and Logpush index JSON fields). Returns the line, for tests. */
export function log(event: string, fields: Record<string, unknown> = {}, level: LogLevel = "info"): string {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event: redactString(event), ...(redact(fields) as object) });
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
  return line;
}

// ---------- Alerts ----------

export type AlertResult = "sent" | "cooldown" | "no_webhook" | "failed";

/**
 * Raises an alert. The cooldown is claimed in one atomic statement (an upsert that only succeeds once the
 * previous alert of this kind is older than the cooldown), so parallel requests can't each send one.
 * Alerts that lose the claim are counted and reported in the next message. If delivery fails, the claim
 * is shortened to ALERT_RETRY_AFTER_FAILURE_MS, so one failed POST doesn't mute the kind for 15 minutes
 * (and a webhook that stays down is retried once a minute, not on every event).
 */
export async function alert(
  env: Env,
  kind: AlertKind,
  detail: Record<string, unknown> = {},
  opts: { now?: number; cooldownMs?: number } = {},
): Promise<AlertResult> {
  const now = opts.now ?? Date.now();
  const cooldownMs = opts.cooldownMs ?? ALERT_COOLDOWN_MS;
  const safe = redact(detail) as Record<string, unknown>;
  try {
    const prev = await env.DB.prepare("SELECT suppressed FROM alert_state WHERE kind = ?1").bind(kind).first<{ suppressed: number }>();
    const claim = await env.DB.prepare(
      `INSERT INTO alert_state (kind, last_sent_at, suppressed) VALUES (?1, ?2, 0)
       ON CONFLICT (kind) DO UPDATE SET last_sent_at = excluded.last_sent_at, suppressed = 0
       WHERE alert_state.last_sent_at <= ?2 - ?3`,
    )
      .bind(kind, now, cooldownMs)
      .run();
    if (claim.meta.changes !== 1) {
      await env.DB.prepare("UPDATE alert_state SET suppressed = suppressed + 1 WHERE kind = ?1").bind(kind).run();
      return "cooldown";
    }
    const suppressed = prev?.suppressed ?? 0;
    log("alert", { kind, detail: safe, suppressed }, "warn");

    const url = env.ALERT_WEBHOOK_URL;
    if (!url) return "no_webhook";
    if (!url.startsWith("https://")) {
      log("alert.misconfigured", { reason: "ALERT_WEBHOOK_URL must be https" }, "error");
      return "failed";
    }
    const more = suppressed ? ` (+${suppressed} more during the cooldown)` : "";
    const body = JSON.stringify({ text: `[${kind}] ${JSON.stringify(safe)}${more} at ${new Date(now).toISOString()}` });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (env.ALERT_WEBHOOK_SECRET) {
      const id = `alert_${kind}_${now}`;
      const ts = Math.floor(now / 1000);
      headers["webhook-id"] = id;
      headers["webhook-timestamp"] = String(ts);
      headers["webhook-signature"] = await signWebhook(id, ts, body, env.ALERT_WEBHOOK_SECRET);
    }
    // No redirects: a webhook URL that starts redirecting is misconfigured or hijacked (ASVS 5.0 15.3.2).
    let res: Response;
    try {
      res = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(5000) });
    } catch (e) {
      log("alert.delivery_failed", { kind, error: e }, "error");
      await releaseClaim(env, kind, now, cooldownMs, suppressed);
      return "failed";
    }
    if (!res.ok) {
      log("alert.delivery_failed", { kind, status: res.status }, "error");
      await releaseClaim(env, kind, now, cooldownMs, suppressed);
      return "failed";
    }
    return "sent";
  } catch (e) {
    log("alert.delivery_failed", { kind, error: e }, "error");
    return "failed";
  }
}

/** Moves our claim back so the next alert of this kind may be sent after ALERT_RETRY_AFTER_FAILURE_MS. Keeps the suppressed count. */
async function releaseClaim(env: Env, kind: AlertKind, claimedAt: number, cooldownMs: number, suppressed: number): Promise<void> {
  try {
    await env.DB.prepare("UPDATE alert_state SET last_sent_at = ?2, suppressed = suppressed + ?4 WHERE kind = ?1 AND last_sent_at = ?3")
      .bind(kind, claimedAt - cooldownMs + Math.min(ALERT_RETRY_AFTER_FAILURE_MS, cooldownMs), claimedAt, suppressed + 1)
      .run();
  } catch {
    /* monitoring must not break the request */
  }
}

// ---------- Error spikes ----------

/**
 * Counts one 5xx in the current minute and alerts when the rolling five-minute total reaches the
 * threshold. Per-minute buckets keep it to one row per minute however many errors arrive.
 */
export async function recordServerError(env: Env, now = Date.now()): Promise<{ count: number; raised: boolean }> {
  const minute = Math.floor(now / 60_000);
  const threshold = Number(env.ERROR_SPIKE_THRESHOLD) || DEFAULT_ERROR_SPIKE_THRESHOLD;
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO error_counts (minute, count) VALUES (?1, 1) ON CONFLICT (minute) DO UPDATE SET count = count + 1",
      ).bind(minute),
      env.DB.prepare("DELETE FROM error_counts WHERE minute < ?1").bind(minute - 60),
    ]);
    const row = await env.DB.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM error_counts WHERE minute > ?1")
      .bind(minute - ERROR_WINDOW_MINUTES)
      .first<{ n: number }>();
    const count = row?.n ?? 0;
    if (count < threshold) return { count, raised: false };
    const result = await alert(env, "error_spike", { count, windowMinutes: ERROR_WINDOW_MINUTES, threshold }, { now });
    return { count, raised: result !== "cooldown" };
  } catch {
    // The database itself may be what is failing; the request already has its 500.
    return { count: 0, raised: false };
  }
}

// ---------- Health ----------

/** For uptime checks. Says whether the database answers, and nothing about why not. */
export async function healthCheck(db: D1Database): Promise<{ status: number; body: { ok: boolean; db: "ok" | "error" } }> {
  try {
    const row = await db.prepare("SELECT 1 AS one").first<{ one: number }>();
    if (row?.one === 1) return { status: 200, body: { ok: true, db: "ok" } };
  } catch {
    /* fall through */
  }
  return { status: 503, body: { ok: false, db: "error" } };
}

// ---------- Scheduled checks ----------

/**
 * Cron job: an audit chain that doesn't verify means someone changed or removed rows (chapter 22).
 * The 30-minute run checks rows added since the last checkpoint; `full: true` (the daily run) walks the
 * whole chain. A check that throws (D1 down, a timeout) raises its own alert: silence must not look like "ok".
 */
export async function runScheduledChecks(env: Env, opts: { full?: boolean } = {}): Promise<{ auditChain: "ok" | "broken" | "error" }> {
  let chain;
  try {
    chain = await verifyAuditChainFrom(env, { full: opts.full });
  } catch (e) {
    log("audit.check_failed", { error: e }, "error");
    await alert(env, "audit_check_failed", { full: opts.full === true });
    return { auditChain: "error" };
  }
  if (chain.ok) return { auditChain: "ok" };
  await alert(env, "audit_chain_broken", { brokenAt: chain.brokenAt });
  return { auditChain: "broken" };
}
