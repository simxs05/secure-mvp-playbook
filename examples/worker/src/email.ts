import type { Env } from "./env";

/**
 * Outgoing email. In mock mode (the default) nothing leaves the Worker: the message is written
 * to the `outbox` table so you can inspect it. Live mode uses a send-only API key.
 * Redirects are not followed (ASVS 5.0 15.3.2): the API key must never be replayed to another host.
 */
export async function sendEmail(env: Env, to: string, subject: string, body: string): Promise<void> {
  if (env.MODE !== "live") {
    await env.DB.prepare("INSERT INTO outbox (at, to_addr, subject, body) VALUES (?1, ?2, ?3, ?4)")
      .bind(Date.now(), to, subject, body)
      .run();
    return;
  }
  if (!env.EMAIL_FROM || !env.EMAIL_SEND_KEY) throw new Error("email not configured: set EMAIL_FROM and EMAIL_SEND_KEY");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.EMAIL_SEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, text: body }),
    redirect: "manual",
  });
  if (!res.ok) throw new Error(`email send failed: ${res.status}`);
}
