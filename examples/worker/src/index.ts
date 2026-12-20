/**
 * A complete, minimal Worker that wires the playbook together:
 *   POST /api/subscribe            newsletter signup: honeypot, bot check, rate limits, double opt-in
 *   GET  /api/confirm?token=       single-use, expiring, hashed confirmation token
 *   POST /api/admin/magic-link     request a sign-in link (same response whether or not the email exists)
 *   GET  /api/admin/verify?token=  single-use magic link -> session cookie + CSRF token
 *   POST /api/admin/export         protected: session + CSRF, writes to the audit log
 *   POST /api/admin/logout-all     "sign out everywhere"
 *   POST /api/webhooks/email       signature on the raw body, replay window, idempotent by event ID
 */
import { checkCsrf } from "./csrf";
import { randomToken, sha256Hex } from "./crypto";
import { sendEmail } from "./email";
import type { Env } from "./env";
import { json } from "./headers";
import { rateLimit } from "./rate-limit";
import { clearCookie, createSession, readSession, revokeAllSessions, sessionCookie } from "./session";
import { verifyTurnstile } from "./turnstile";
import { verifyWebhook } from "./webhook-verify";

export type { Env };

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[a-z]{2,24}$/i;
const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
const MAGIC_TTL_MS = 15 * 60 * 1000;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Safe by default: mock mode refuses to run unless explicitly allowed (never in production).
    if (env.MODE !== "live" && env.ALLOW_MOCK !== "true") return json({ error: "misconfigured" }, 503);

    const url = new URL(req.url);
    const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
    try {
      switch (`${req.method} ${url.pathname}`) {
        case "POST /api/subscribe":
          return await subscribe(req, env, ip);
        case "GET /api/confirm":
          return await confirm(url, env);
        case "POST /api/admin/magic-link":
          return await magicLink(req, env, ip);
        case "GET /api/admin/verify":
          return await verifyMagicLink(url, env);
        case "POST /api/admin/export":
          return await adminExport(req, env, ip);
        case "POST /api/admin/logout-all":
          return await logoutAll(req, env);
        case "POST /api/webhooks/email":
          return await emailWebhook(req, env);
        default:
          return json({ error: "not_found" }, 404);
      }
    } catch {
      // Never leak stack traces or internals to the client.
      return json({ error: "internal" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

async function botCheck(env: Env, token: string, ip: string): Promise<boolean> {
  if (env.MODE !== "live") return token === "mock-pass";
  return verifyTurnstile(token, env.TURNSTILE_SECRET ?? "", ip);
}

async function readForm(req: Request): Promise<Record<string, string>> {
  if (!(req.headers.get("Content-Type") ?? "").includes("application/json")) return {};
  const text = await req.text();
  if (text.length > 4096) return {}; // cap body size
  try {
    const data = JSON.parse(text);
    return typeof data === "object" && data ? data : {};
  } catch {
    return {};
  }
}

async function subscribe(req: Request, env: Env, ip: string): Promise<Response> {
  const body = await readForm(req);
  const email = String(body.email ?? "").trim().toLowerCase();

  // Honeypot: bots fill hidden fields. Pretend success so they learn nothing.
  if (body.website) return json({ ok: true }, 202);
  if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);
  if (!(await botCheck(env, String(body.turnstile ?? ""), ip))) return json({ error: "bot_check_failed" }, 403);

  const byIp = await rateLimit(env.DB, `sub:ip:${ip}`, 5, 600);
  const byEmail = await rateLimit(env.DB, `sub:email:${email}`, 3, 3600);
  if (!byIp.allowed || !byEmail.allowed) return json({ error: "rate_limited" }, 429, { "Retry-After": "600" });

  const existing = await env.DB.prepare("SELECT status FROM subscribers WHERE email = ?1").bind(email).first<{ status: string }>();
  if (existing?.status !== "active") {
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
  // Same response for new, pending and already-active emails: no account enumeration.
  return json({ ok: true }, 202);
}

async function confirm(url: URL, env: Env): Promise<Response> {
  const token = url.searchParams.get("token") ?? "";
  if (token.length < 20 || token.length > 100) return json({ error: "invalid_token" }, 400);
  const hash = await sha256Hex(token);
  const res = await env.DB.prepare(
    `UPDATE subscribers SET status = 'active', confirmed_at = ?2, token_hash = NULL, token_expires = NULL
     WHERE token_hash = ?1 AND status = 'pending' AND token_expires > ?2`,
  )
    .bind(hash, Date.now())
    .run();
  if (!res.meta.changes) return json({ error: "invalid_token" }, 400);
  return json({ ok: true });
}

async function magicLink(req: Request, env: Env, ip: string): Promise<Response> {
  const body = await readForm(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const limit = await rateLimit(env.DB, `magic:ip:${ip}`, 5, 900);
  if (!limit.allowed) return json({ error: "rate_limited" }, 429);

  const admin = await env.DB.prepare("SELECT id FROM admins WHERE email = ?1").bind(email).first<{ id: string }>();
  if (admin) {
    const token = randomToken();
    await env.DB.prepare("INSERT INTO magic_links (token_hash, admin_id, expires_at) VALUES (?1, ?2, ?3)")
      .bind(await sha256Hex(token), admin.id, Date.now() + MAGIC_TTL_MS)
      .run();
    await sendEmail(env, email, "Your sign-in link", `${env.APP_ORIGIN}/api/admin/verify?token=${token}`);
  }
  return json({ ok: true }, 202); // identical response either way
}

async function verifyMagicLink(url: URL, env: Env): Promise<Response> {
  const token = url.searchParams.get("token") ?? "";
  const hash = await sha256Hex(token);
  const now = Date.now();
  // Atomic single use: only one request can flip used_at from NULL.
  const row = await env.DB.prepare(
    "UPDATE magic_links SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2 RETURNING admin_id",
  )
    .bind(hash, now)
    .first<{ admin_id: string }>();
  if (!row) return json({ error: "invalid_link" }, 400);

  const session = await createSession(env.DB, row.admin_id, now);
  await audit(env, row.admin_id, "login", null, null);
  return json({ ok: true, csrf: session.csrf }, 200, { "Set-Cookie": sessionCookie(session.id) });
}

async function adminExport(req: Request, env: Env, ip: string): Promise<Response> {
  const session = await readSession(env.DB, req);
  if (!session) return json({ error: "unauthorized" }, 401);
  if (!checkCsrf(req, env.APP_ORIGIN, session.csrf)) return json({ error: "csrf" }, 403);

  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE status = 'active'").first<{ n: number }>();
  await audit(env, session.userId, "export_subscribers", null, ip);
  return json({ ok: true, active: row?.n ?? 0 });
}

async function logoutAll(req: Request, env: Env): Promise<Response> {
  const session = await readSession(env.DB, req);
  if (!session) return json({ error: "unauthorized" }, 401);
  if (!checkCsrf(req, env.APP_ORIGIN, session.csrf)) return json({ error: "csrf" }, 403);
  await revokeAllSessions(env.DB, session.userId);
  await audit(env, session.userId, "logout_all", null, null);
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
}

async function emailWebhook(req: Request, env: Env): Promise<Response> {
  const raw = await req.text(); // RAW body: verify before parsing
  if (!(await verifyWebhook(raw, req.headers, env.WEBHOOK_SECRET))) return json({ error: "bad_signature" }, 400);

  const id = req.headers.get("svix-id") ?? req.headers.get("webhook-id") ?? "";
  const first = await env.DB.prepare("INSERT INTO webhook_events (id, received_at) VALUES (?1, ?2) ON CONFLICT (id) DO NOTHING")
    .bind(id, Date.now())
    .run();
  if (!first.meta.changes) return json({ ok: true, duplicate: true });

  const event = JSON.parse(raw) as { type?: string; data?: { to?: string[] } };
  if (event.type === "email.complained" || event.type === "email.bounced") {
    for (const to of event.data?.to ?? []) {
      await env.DB.prepare("UPDATE subscribers SET status = 'unsubscribed' WHERE email = ?1").bind(to.toLowerCase()).run();
    }
  }
  return json({ ok: true });
}

async function audit(env: Env, actor: string, action: string, target: string | null, ip: string | null): Promise<void> {
  await env.DB.prepare("INSERT INTO audit_log (at, actor, action, target, ip) VALUES (?1, ?2, ?3, ?4, ?5)")
    .bind(Date.now(), actor, action, target, ip)
    .run();
}
