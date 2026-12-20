import { timingSafeEqual } from "./crypto";

const TOLERANCE_S = 5 * 60;

/**
 * Verify a Standard Webhooks / Svix signature (used by Resend and others).
 * Signed content: `${id}.${timestamp}.${rawBody}`, HMAC-SHA256, secret "whsec_<base64>".
 * Pass the RAW body string: re-serialised JSON will not match.
 */
export async function verifyWebhook(
  rawBody: string,
  headers: Headers,
  secret: string,
  nowS = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const id = headers.get("svix-id") ?? headers.get("webhook-id");
  const ts = headers.get("svix-timestamp") ?? headers.get("webhook-timestamp");
  const sigHeader = headers.get("svix-signature") ?? headers.get("webhook-signature");
  if (!id || !ts || !sigHeader) return false;
  if (!/^\d+$/.test(ts) || Math.abs(nowS - Number(ts)) > TOLERANCE_S) return false; // replay window

  const keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${rawBody}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));

  // Header may hold several space-separated "v1,<sig>" entries (key rotation).
  return sigHeader.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    return version === "v1" && !!sig && timingSafeEqual(sig, expected);
  });
}
