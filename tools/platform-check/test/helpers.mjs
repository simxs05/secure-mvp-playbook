import { readFileSync } from "node:fs";

export const ENV = {
  supabase: { SUPABASE_ACCESS_TOKEN: "sbp_test_token_value_0123456789", SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst" },
  vercel: { VERCEL_TOKEN: "vercel_test_token_value_0123456789", VERCEL_PROJECT_ID: "prj_test" },
  cloudflare: {
    CLOUDFLARE_API_TOKEN: "cf_test_token_value_0123456789",
    CLOUDFLARE_ZONE_ID: "0123456789abcdef0123456789abcdef",
    CLOUDFLARE_ACCOUNT_ID: "fedcba9876543210fedcba9876543210",
    CLOUDFLARE_WORKER_NAME: "app",
  },
};

export const TOKENS = [ENV.supabase.SUPABASE_ACCESS_TOKEN, ENV.vercel.VERCEL_TOKEN, ENV.cloudflare.CLOUDFLARE_API_TOKEN];

/** Values planted in the fixtures that must never reach any output. */
export const PLANTED_SECRETS = [
  "fixture-smtp-password-must-never-print",
  "fixture-google-secret-must-never-print",
  "fixture-jwt-secret-must-never-print",
  "fixture-plain-stripe-value-must-never-print",
  "fixture-public-service-role-must-never-print",
];

export function loadFixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
}

/**
 * A fake fetch that answers from a recorded fixture ({ "/path?query": { status, body } }) and records
 * every call. Unknown paths get a 404 like the real APIs.
 */
export function fakeFetch(fixture, overrides = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = new URL(url);
    const key = u.pathname + u.search;
    calls.push({ url: String(url), host: u.host, key, method: init.method, headers: init.headers ?? {}, redirect: init.redirect });
    const hit = overrides[key] ?? fixture[key];
    if (typeof hit === "function") return hit();
    if (!hit) return new Response(JSON.stringify({ message: "not found" }), { status: 404, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify(hit.body), { status: hit.status, headers: { "Content-Type": "application/json" } });
  };
  fn.calls = calls;
  return fn;
}

export const byId = (results) => Object.fromEntries(results.map((r) => [r.id, r]));
