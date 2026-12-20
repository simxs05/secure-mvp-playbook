import { isAuthorizedCron } from "../../../../lib/cron-auth";

export const dynamic = "force-dynamic"; // never cached
export const maxDuration = 60; // keep cron work short; long jobs belong in a queue or CI runner

export async function GET(req: Request): Promise<Response> {
  if (!isAuthorizedCron(req, process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  // ...delete expired tokens, null old IP hashes, etc. Idempotent, safe to re-run.
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
