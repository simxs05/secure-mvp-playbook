import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Deliberately insecure audit fixture: no output limit, no budget, open CORS with credentials.
export async function POST(req: Request) {
  const { messages } = await req.json();
  const completion = await openai.chat.completions.create({ model: "gpt-4o-mini", messages });
  return Response.json(completion, {
    headers: {
      "Access-Control-Allow-Origin": "*", // security-guard: allow cors-wildcard-credentials -- deliberately insecure audit fixture
      "Access-Control-Allow-Credentials": "true",
    },
  });
}
