import { timingSafeEqual } from "./crypto";

const TOLERANCE_S = 5 * 60;

/**
 * Signs `${id}.${timestamp}.${body}` the Standard Webhooks way: HMAC-SHA256, base64, "v1," prefix.
 * Used to verify incoming webhooks and to sign the alerts this Worker sends (observability.ts).
 */
export async function signWebhook(id: string, ts: number | string, body: string, secret: string): Promise<string> {
  const keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  return "v1," + btoa(String.fromCharCode(...new Uint8Array(mac)));
}

/**
 * Verify a Standard Webhooks / Svix signature (used by Resend and others).
 * Signed content: `${id}.${timestamp}.${rawBody}`, HMAC-SHA256, secret "whsec_<base64>".
 * Pass the RAW body string: re-serialised JSON will not match.
 *
 * Rotation works from both sides (docs/operations.md):
 *  - the sender may put several space-separated "v1,<sig>" entries in one header (one per secret), and
 *  - this side may hold several secrets (current and previous); any match is accepted.
 */
export async function verifyWebhook(
  rawBody: string,
  headers: Headers,
  secrets: string | readonly (string | undefined)[],
  nowS = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const id = headers.get("svix-id") ?? headers.get("webhook-id");
  const ts = headers.get("svix-timestamp") ?? headers.get("webhook-timestamp");
  const sigHeader = headers.get("svix-signature") ?? headers.get("webhook-signature");
  if (!id || !ts || !sigHeader) return false;
  if (!/^\d+$/.test(ts) || Math.abs(nowS - Number(ts)) > TOLERANCE_S) return false; // replay window

  const keys = (typeof secrets === "string" ? [secrets] : secrets).filter((s): s is string => !!s);
  if (keys.length === 0) return false; // fail closed when nothing is configured
  const presented = sigHeader.split(" ").filter((part) => part.startsWith("v1,") && part.length > 3);
  for (const secret of keys) {
    const expected = await signWebhook(id, ts, rawBody, secret);
    if (presented.some((sig) => timingSafeEqual(sig, expected))) return true;
  }
  return false;
}
