import OpenAI from "openai";
import { requireUser } from "../../../lib/auth";
import { reserveBudget } from "../../../lib/budget";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: Request) {
  const auth = await requireUser();
  if (!auth) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { message } = await req.json();
  if (typeof message !== "string" || message.length > 4000) return Response.json({ error: "invalid" }, { status: 400 });
  if (!(await reserveBudget(auth.user.id, 2))) return Response.json({ error: "budget" }, { status: 429 });
  const completion = await openai.chat.completions.create({ model: "gpt-4o-mini", max_tokens: 500, messages: [{ role: "user", content: message }] });
  return Response.json({ reply: completion.choices[0]?.message.content ?? "" });
}
