/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`.
 * Fails CLOSED: if the secret isn't configured, nothing runs (an unset variable must never mean "open").
 * Fails LOUDLY: a missing or too-short secret is a deploy mistake, not an attacker, so the route answers
 * 500 with the reason and logs it (cronSecretProblem), instead of a silent 401 that looks like "cron is
 * running and rejecting strangers" while no job has run for weeks.
 */
export const MIN_CRON_SECRET_LENGTH = 32;

/** Why the configured secret can't be used, or null when it can. Never includes the secret itself. */
export function cronSecretProblem(secret: string | undefined): string | null {
  if (!secret) return "CRON_SECRET is not set";
  if (secret.length < MIN_CRON_SECRET_LENGTH) return `CRON_SECRET is shorter than ${MIN_CRON_SECRET_LENGTH} characters`;
  return null;
}

export function isAuthorizedCron(req: Request, secret: string | undefined): boolean {
  if (!secret || cronSecretProblem(secret)) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < header.length; i++) diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/**
 * The response for a cron request that may not run: 500 with the configuration problem (logged too), or
 * 401 for a wrong or missing Authorization header. null means authorized.
 */
export function cronAuthResponse(req: Request, secret: string | undefined): Response | null {
  const problem = cronSecretProblem(secret);
  const headers = { "Cache-Control": "no-store" };
  if (problem) {
    console.error(JSON.stringify({ event: "cron.misconfigured", reason: problem }));
    return Response.json({ error: "cron_misconfigured", reason: problem }, { status: 500, headers });
  }
  if (!isAuthorizedCron(req, secret)) return new Response("Unauthorized", { status: 401, headers });
  return null;
}
