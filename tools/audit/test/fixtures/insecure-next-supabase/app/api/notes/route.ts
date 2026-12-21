import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Deliberately insecure audit fixture: no check of who is calling.
export async function POST(req: Request) {
  const { owner, body } = await req.json();
  await db.from("notes").insert({ owner, body });
  return Response.json({ ok: true });
}
