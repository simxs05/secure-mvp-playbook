import { cronAuthResponse } from "../../../../lib/cron-auth";

export const dynamic = "force-dynamic"; // never cached
export const maxDuration = 60; // keep cron work short; long jobs belong in a queue or CI runner

export async function GET(req: Request): Promise<Response> {
  // 500 with the reason if CRON_SECRET is missing or too short (a deploy mistake), 401 for a wrong header.
  const denied = cronAuthResponse(req, process.env.CRON_SECRET);
  if (denied) return denied;
  // ...delete expired tokens, null old IP hashes, etc. Idempotent, safe to re-run.
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
