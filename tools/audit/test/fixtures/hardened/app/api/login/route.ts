import { cookies } from "next/headers";
import { rateLimit } from "../../../lib/rate-limit";

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  if (!(await rateLimit(`login:${ip}`, 10, 600))) return Response.json({ error: "slow down" }, { status: 429 });
  const token = crypto.randomUUID();
  const store = await cookies();
  store.set("__Host-session", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
  return Response.json({ ok: true });
}
