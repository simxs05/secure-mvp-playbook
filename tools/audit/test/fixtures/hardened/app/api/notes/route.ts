import { requireUser } from "../../../lib/auth";

export async function POST(req: Request) {
  const auth = await requireUser();
  if (!auth) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { body } = await req.json();
  if (typeof body !== "string" || body.length > 10000) return Response.json({ error: "invalid" }, { status: 400 });
  const { error } = await auth.supabase.from("notes").insert({ body }); // owner defaults to auth.uid(); RLS checks it
  return Response.json({ ok: !error });
}
