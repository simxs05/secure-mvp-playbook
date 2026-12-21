import { requireUser } from "../../../lib/auth";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, number[]> = { "image/png": [0x89, 0x50, 0x4e, 0x47], "image/jpeg": [0xff, 0xd8, 0xff] };

export async function POST(req: Request) {
  const auth = await requireUser();
  if (!auth) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) return Response.json({ error: "too big" }, { status: 413 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size > MAX_UPLOAD_BYTES) return Response.json({ error: "invalid" }, { status: 400 });
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const type = Object.entries(ALLOWED_TYPES).find(([, magic]) => magic.every((b, i) => head[i] === b))?.[0];
  if (!type) return Response.json({ error: "type" }, { status: 415 });
  await auth.supabase.storage.from("uploads").upload(`${auth.user.id}/${crypto.randomUUID()}`, file, { contentType: type });
  return Response.json({ ok: true });
}
