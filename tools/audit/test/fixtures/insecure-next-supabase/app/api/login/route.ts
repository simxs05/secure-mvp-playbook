import { cookies } from "next/headers";

// Deliberately insecure audit fixture: no rate limit, weak cookie.
export async function POST(req: Request) {
  const { email, password } = await req.json();
  const token = await checkPassword(email, password);
  cookies().set("sid", token, { path: "/" });
  return Response.json({ ok: true });
}

async function checkPassword(email: string, password: string): Promise<string> {
  return `${email}:${password.length}`;
}
