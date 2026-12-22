/**
 * Server-side Turnstile validation. Never trust the widget alone.
 * Also checks the hostname the challenge was solved on, so a token solved on another site is rejected.
 * Redirects are not followed (ASVS 5.0 15.3.2): a redirect from the siteverify endpoint is treated as a failure.
 */
export async function verifyTurnstile(token: string, secret: string, ip: string | undefined, expectedHostname: string): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, redirect: "manual" });
  if (!res.ok) return false;
  const data = (await res.json()) as { success: boolean; hostname?: string };
  return data.success === true && data.hostname === expectedHostname;
}
