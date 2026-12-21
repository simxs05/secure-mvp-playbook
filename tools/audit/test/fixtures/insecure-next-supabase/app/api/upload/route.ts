import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

// Deliberately insecure audit fixture: any file, any size, the user's own filename.
export async function POST(req: Request) {
  const session = req.headers.get("authorization");
  if (!session) return new Response("Unauthorized", { status: 401 });
  const form = await req.formData();
  const file = form.get("file") as File;
  await db.storage.from("uploads").upload(file.name, file);
  return Response.json({ ok: true });
}
