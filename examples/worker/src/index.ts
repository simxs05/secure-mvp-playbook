/**
 * A complete, minimal Worker that wires the playbook together:
 *   POST /api/subscribe              signup: size limit, honeypot, bot check, rate limits, double opt-in, suppression
 *   GET  /api/confirm?token=         interstitial page only (email scanners prefetch links; GET must not consume)
 *   POST /api/confirm                consumes the single-use, expiring, hashed token
 *   POST /api/admin/magic-link       sign-in link: bot check, per-IP and per-email limits, same answer either way;
 *                                    a new link revokes that admin's older unused links
 *   GET  /api/admin/verify?token=    interstitial page only
 *   POST /api/admin/verify           consumes the link -> __Host- session cookie + CSRF token
 *   GET  /api/admin/session          returns the CSRF token for the current session (SPA reloads)
 *   POST /api/admin/export           protected: session + CSRF, written to the audit log
 *   POST /api/admin/logout           ends this session, Clear-Site-Data
 *   POST /api/admin/logout-all       "sign out everywhere", Clear-Site-Data
 *   POST /api/webhooks/email         signature on the raw body, replay window, atomic + idempotent processing
 *   POST /csp-report                 CSP violation reports: size-limited, trimmed, capped per day
 *   GET  /healthz                    {ok, db} for uptime checks, nothing else
 * Before any route: decoy paths and the canary API key are logged to the hash-chained audit log (honeytokens).
 * After any route: HTML responses get CSP reporting and honour Global Privacy Control; 5xx responses are
 * counted and raise an "error_spike" alert past a threshold (observability.ts).
 * Scheduled (crons in wrangler.toml): every 30 minutes verify the audit chain and alert if it is broken;
 * once a day also run the retention job (retention.ts), which records its counts in the audit log.
 */
import { appendAudit } from "./audit-log";
import { checkCsrf } from "./csrf";
import { keyedHash, randomToken, sha256Hex } from "./crypto";
import { handleCspReport } from "./csp-report";
import { sendEmail } from "./email";
import type { Env } from "./env";
import { applyPrivacySignals } from "./gpc";
import { healthCheck, log, recordServerError, runScheduledChecks } from "./observability";
import { html, json, withCspReporting } from "./headers";
import { handleHoneypot, isCanaryKey, isHoneypotPath, presentedKey } from "./honeytoken";
import { rateLimit } from "./rate-limit";
import { RETENTION_CRON, runRetention } from "./retention";
import { createSession, readSession, revokeAllSessions, revokeSession, sessionCookie, signOutHeaders } from "./session";
import { verifyTurnstile } from "./turnstile";
import { verifyWebhook } from "./webhook-verify";

export type { Env };

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[a-z]{2,24}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;
const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
const MAGIC_TTL_MS = 10 * 60 * 1000; // ASVS 5.0 6.5.5: out-of-band sign-in requests live at most 10 minutes
const MAX_BODY = 4096;
/** Statuses that must never receive mail again, whatever anyone submits. */
const SUPPRESSED = new Set(["active", "complained", "bounced"]);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Safe by default: mock mode refuses to run unless explicitly allowed (never in production).
    if (env.MODE !== "live" && env.ALLOW_MOCK !== "true") return json({ error: "misconfigured" }, 503);

    const url = new URL(req.url);
    const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
    try {
      // Tripwires first, before any auth: nothing legitimate ever requests these.
      if (isHoneypotPath(url.pathname)) return await handleHoneypot(env, req, "path");
      if (isCanaryKey(env, presentedKey(req))) return await handleHoneypot(env, req, "canary_key");

      const res = await route(req, env, url, ip);
      if (res.status >= 500) await recordServerError(env);
      if (!(res.headers.get("Content-Type") ?? "").startsWith("text/html")) return res;
      return applyPrivacySignals(req, withCspReporting(res, env.APP_ORIGIN));
    } catch (e) {
      // Never leak stack traces or internals to the client. The log line is redacted (observability.ts).
      log("request.error", { method: req.method, path: url.pathname, error: e }, "error");
      await recordServerError(env);
      return json({ error: "internal" }, 500);
    }
  },

  async scheduled(event: ScheduledController, env: Env): Promise<void> {
    // Retention first, so the chain check right after also covers the entry it appends.
    if (event.cron === RETENTION_CRON) await runRetention(env);
    await runScheduledChecks(env);
  },
} satisfies ExportedHandler<Env>;


async function route(req: Request, env: Env, url: URL, ip: string): Promise<Response> {
  switch (`${req.method} ${url.pathname}`) {
    case "POST /api/subscribe":
      return await subscribe(req, env, url, ip);
    case "GET /api/confirm":
      return interstitial(url, "/api/confirm", "Confirm your subscription");
    case "POST /api/confirm":
      return await confirm(req, env);
    case "POST /api/admin/magic-link":
      return await magicLink(req, env, url, ip);
    case "GET /api/admin/verify":
      return interstitial(url, "/api/admin/verify", "Sign in");
    case "POST /api/admin/verify":
      return await verifyMagicLink(req, env, ip);
    case "GET /api/admin/session":
      return await currentSession(req, env);
    case "POST /api/admin/export":
      return await adminExport(req, env, ip);
    case "POST /api/admin/logout":
      return await logout(req, env);
    case "POST /api/admin/logout-all":
      return await logoutAll(req, env);
    case "POST /api/webhooks/email":
      return await emailWebhook(req, env);
    case "POST /csp-report":
      return await handleCspReport(req, env);
    case "GET /healthz": {
      const health = await healthCheck(env.DB);
      return json(health.body, health.status);
    }
    default:
      return json({ error: "not_found" }, 404);
  }
}

/**
 * Links in emails are fetched by security scanners (Safe Links, Proofpoint, Gmail) before the person clicks.
 * So GET only shows a page with a button; the button POSTs, and only the POST consumes the token.
 */
function interstitial(url: URL, action: string, label: string): Response {
  const token = url.searchParams.get("token") ?? "";
  if (!TOKEN_RE.test(token)) return html("<p>This link is invalid or has expired.</p>", 400);
  return html(`<form method="post" action="${action}"><input type="hidden" name="token" value="${token}"><button>${label}</button></form>`);
}

async function botCheck(env: Env, token: string, ip: string, hostname: string): Promise<boolean> {
  if (env.MODE !== "live") return token === "mock-pass";
  return verifyTurnstile(token, env.TURNSTILE_SECRET ?? "", ip, hostname);
}

/** Reads a small JSON or form body. Rejects oversized bodies before reading them. */
async function readBody(req: Request): Promise<Record<string, string>> {
  const declared = Number(req.headers.get("Content-Length") ?? "0");
  if (declared > MAX_BODY) return {};
  const text = await req.text();
  if (text.length > MAX_BODY) return {};
  const type = req.headers.get("Content-Type") ?? "";
  try {
    if (type.includes("application/json")) {
      const data = JSON.parse(text);
      return typeof data === "object" && data ? data : {};
    }
    if (type.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
  } catch {
    /* fall through */
  }
  return {};
}

async function subscribe(req: Request, env: Env, url: URL, ip: string): Promise<Response> {
  const body = await readBody(req);
  const email = String(body.email ?? "").trim().toLowerCase();

  // Honeypot: bots fill hidden fields. Pretend success so they learn nothing.
  if (body.website) return json({ ok: true }, 202);
  if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);
  if (!(await botCheck(env, String(body.turnstile ?? ""), ip, url.hostname))) return json({ error: "bot_check_failed" }, 403);

  const emailKey = await sha256Hex(email); // no raw emails in rate-limit keys
  const byIp = await rateLimit(env.DB, `sub:ip:${ip}`, 5, 600);
  const byEmail = await rateLimit(env.DB, `sub:email:${emailKey}`, 3, 3600);
  if (!byIp.allowed || !byEmail.allowed) return json({ error: "rate_limited" }, 429, { "Retry-After": "600" });

  const existing = await env.DB.prepare("SELECT status FROM subscribers WHERE email = ?1").bind(email).first<{ status: string }>();
  // Never re-mail an active, complained or bounced address, whoever submits it.
  if (!existing || !SUPPRESSED.has(existing.status)) {
    const token = randomToken();
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO subscribers (email, status, token_hash, token_expires, created_at) VALUES (?1, 'pending', ?2, ?3, ?4)
       ON CONFLICT (email) DO UPDATE SET status = 'pending', token_hash = ?2, token_expires = ?3`,
    )
      .bind(email, await sha256Hex(token), now + CONFIRM_TTL_MS, now)
      .run();
    await sendEmail(env, email, "Confirm your subscription", `${env.APP_ORIGIN}/api/confirm?token=${token}`);
  }
  // Same response for every case: no subscriber enumeration.
  return json({ ok: true }, 202);
}

async function confirm(req: Request, env: Env): Promise<Response> {
  const token = String((await readBody(req)).token ?? "");
  if (!TOKEN_RE.test(token)) return json({ error: "invalid_token" }, 400);
  const res = await env.DB.prepare(
    `UPDATE subscribers SET status = 'active', confirmed_at = ?2, token_hash = NULL, token_expires = NULL
     WHERE token_hash = ?1 AND status = 'pending' AND token_expires > ?2`,
  )
    .bind(await sha256Hex(token), Date.now())
    .run();
  if (!res.meta.changes) return json({ error: "invalid_token" }, 400);
  return json({ ok: true });
}

async function magicLink(req: Request, env: Env, url: URL, ip: string): Promise<Response> {
  const body = await readBody(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!(await botCheck(env, String(body.turnstile ?? ""), ip, url.hostname))) return json({ error: "bot_check_failed" }, 403);
  const byIp = await rateLimit(env.DB, `magic:ip:${ip}`, 5, 900);
  const byEmail = await rateLimit(env.DB, `magic:email:${await sha256Hex(email)}`, 3, 3600); // stops inbox bombing from many IPs
  if (!byIp.allowed || !byEmail.allowed) return json({ error: "rate_limited" }, 429);

  const admin = await env.DB.prepare("SELECT id FROM admins WHERE email = ?1").bind(email).first<{ id: string }>();
  if (admin) {
    const token = randomToken();
    // ASVS 5.0 6.6.2: a link belongs to the request that created it. Issuing a new one deletes that admin's
    // older unused links in the same transaction, so a link from an earlier request (an old email, a
    // forwarded message, an inbox someone else can read) can't be used once a newer one exists.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM magic_links WHERE admin_id = ?1 AND used_at IS NULL").bind(admin.id),
      env.DB.prepare("INSERT INTO magic_links (token_hash, admin_id, expires_at) VALUES (?1, ?2, ?3)").bind(
        await sha256Hex(token),
        admin.id,
        Date.now() + MAGIC_TTL_MS,
      ),
    ]);
    await sendEmail(env, email, "Your sign-in link", `${env.APP_ORIGIN}/api/admin/verify?token=${token}`);
  }
  return json({ ok: true }, 202); // identical response either way
}

async function verifyMagicLink(req: Request, env: Env, ip: string): Promise<Response> {
  const token = String((await readBody(req)).token ?? "");
  if (!TOKEN_RE.test(token)) return json({ error: "invalid_link" }, 400);
  const now = Date.now();
  // Atomic single use: only one request can flip used_at from NULL.
  const row = await env.DB.prepare(
    "UPDATE magic_links SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2 RETURNING admin_id",
  )
    .bind(await sha256Hex(token), now)
    .first<{ admin_id: string }>();
  if (!row) {
    log("auth.failed", { reason: "invalid_or_used_link" }, "warn"); // redacted: no token, no IP
    return json({ error: "invalid_link" }, 400);
  }

  const session = await createSession(env.DB, row.admin_id, now);
  await audit(env, row.admin_id, "login", null, ip);
  return json({ ok: true, csrf: session.csrf }, 200, { "Set-Cookie": sessionCookie(session.id) });
}

async function currentSession(req: Request, env: Env): Promise<Response> {
  const session = await readSession(env.DB, req);
  if (!session) return json({ error: "unauthorized" }, 401);
  return json({ ok: true, csrf: session.csrf });
}

/** Failed authorization is a security event (ASVS 5.0 16.3.2): logged, redacted, never with the session ID. */
function denied(req: Request, status: 401 | 403): Response {
  log("authz.denied", { method: req.method, path: new URL(req.url).pathname, status }, "warn");
  return json({ error: status === 401 ? "unauthorized" : "csrf" }, status);
}

async function adminExport(req: Request, env: Env, ip: string): Promise<Response> {
  const session = await readSession(env.DB, req);
  if (!session) return denied(req, 401);
  if (!checkCsrf(req, env.APP_ORIGIN, session.csrf)) return denied(req, 403);

  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE status = 'active'").first<{ n: number }>();
  await audit(env, session.userId, "export_subscribers", null, ip);
  return json({ ok: true, active: row?.n ?? 0 });
}

async function logoutAll(req: Request, env: Env): Promise<Response> {
  const session = await readSession(env.DB, req);
  if (!session) return denied(req, 401);
  if (!checkCsrf(req, env.APP_ORIGIN, session.csrf)) return denied(req, 403);
  await revokeAllSessions(env.DB, session.userId);
  await audit(env, session.userId, "logout_all", null, null);
  return json({ ok: true }, 200, signOutHeaders());
}

async function logout(req: Request, env: Env): Promise<Response> {
  const session = await readSession(env.DB, req);
  if (!session) return denied(req, 401);
  if (!checkCsrf(req, env.APP_ORIGIN, session.csrf)) return denied(req, 403);
  await revokeSession(env.DB, req);
  await audit(env, session.userId, "logout", null, null);
  return json({ ok: true }, 200, signOutHeaders());
}

async function emailWebhook(req: Request, env: Env): Promise<Response> {
  const raw = await req.text(); // RAW body: verify before parsing
  if (!(await verifyWebhook(raw, req.headers, [env.WEBHOOK_SECRET, env.WEBHOOK_SECRET_PREVIOUS]))) return json({ error: "bad_signature" }, 400);

  const id = req.headers.get("svix-id") ?? req.headers.get("webhook-id") ?? "";
  const seen = await env.DB.prepare("SELECT 1 FROM webhook_events WHERE id = ?1").bind(id).first();
  if (seen) return json({ ok: true, duplicate: true });

  const event = JSON.parse(raw) as { type?: string; data?: { to?: string[] } };
  const status = event.type === "email.complained" ? "complained" : event.type === "email.bounced" ? "bounced" : null;

  // Record the event ID and apply its effects in ONE atomic batch. If anything fails, nothing is stored,
  // the provider retries, and the event is processed then (never "marked done but not done").
  const stmts = [env.DB.prepare("INSERT INTO webhook_events (id, received_at) VALUES (?1, ?2)").bind(id, Date.now())];
  if (status) {
    for (const to of event.data?.to ?? []) {
      stmts.push(env.DB.prepare("UPDATE subscribers SET status = ?2 WHERE email = ?1").bind(to.toLowerCase(), status));
    }
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
}

/** Every audit row goes into the hash chain (audit-log.ts). IPs are stored only as keyed hashes. */
async function audit(env: Env, actor: string, action: string, target: string | null, ip: string | null): Promise<void> {
  await appendAudit(env, { actor, action, target, ipHash: ip ? await keyedHash(env.IP_HASH_KEY, ip) : null });
}
