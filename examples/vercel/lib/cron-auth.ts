/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`.
 * Fails CLOSED: if the secret isn't configured, nothing runs (an unset variable must never mean "open").
 */
export function isAuthorizedCron(req: Request, secret: string | undefined): boolean {
  if (!secret || secret.length < 32) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < header.length; i++) diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
