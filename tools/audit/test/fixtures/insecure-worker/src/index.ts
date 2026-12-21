// Deliberately insecure audit fixture. Do not copy.
export interface Env {
  DB: D1Database;
  AI: Ai;
  WEBHOOK_SECRET: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*", // security-guard: allow cors-wildcard-credentials -- deliberately insecure audit fixture
  "Access-Control-Allow-Credentials": "true",
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    switch (`${req.method} ${url.pathname}`) {
      case "POST /api/login":
        return login(req, env);
      case "POST /api/webhooks/github":
        return githubWebhook(req, env);
      case "POST /api/summarise":
        return summarise(req, env);
      default:
        return new Response("Not found", { status: 404, headers: CORS });
    }
  },
} satisfies ExportedHandler<Env>;

async function login(req: Request, env: Env): Promise<Response> {
  const { email } = (await req.json()) as { email: string };
  const user = await env.DB.prepare(`SELECT id FROM users WHERE email = '${email}'`).first<{ id: string }>();
  if (!user) return new Response("no", { status: 401 });
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (id, user_id) VALUES (?1, ?2)").bind(id, user.id).run();
  return new Response("ok", { headers: { ...CORS, "Set-Cookie": `session=${id}; Path=/` } });
}

async function githubWebhook(req: Request, env: Env): Promise<Response> {
  const body = await req.text();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const expected = "sha256=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (req.headers.get("x-hub-signature-256") != expected) return new Response("bad", { status: 401 }); // plain compare: timing leak
  return new Response("ok");
}

async function summarise(req: Request, env: Env): Promise<Response> {
  const { text, transform } = (await req.json()) as { text: string; transform: string };
  const fn = new Function("t", transform); // security-guard: allow dynamic-code -- deliberately insecure audit fixture
  const out = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", { prompt: `Summarise: ${fn(text)}` });
  return Response.json(out, { headers: CORS });
}
