/**
 * The only way platform-check talks to the network.
 *
 * Three guarantees, each covered by a test in test/http.test.mjs:
 *  1. Read-only: every request goes through assertReadOnly(), which throws before fetch is called
 *     for any method other than GET. The client exposes no way to send a body.
 *  2. Tokens go only to the provider's own API host over HTTPS (ALLOWED_HOSTS), never to a URL built
 *     from a response or from user input.
 *  3. Tokens never appear in output: error messages are built from the status, the path and the
 *     provider's short error message, then passed through redact(). Response bodies are never printed.
 */

export const READ_ONLY_METHODS = Object.freeze(["GET"]);

/** The only hosts a token is ever sent to. */
export const ALLOWED_HOSTS = Object.freeze(["api.supabase.com", "api.vercel.com", "api.cloudflare.com"]);

const TIMEOUT_MS = 15_000;

export class ReadOnlyViolation extends Error {
  constructor(method) {
    super(`platform-check is read-only: refused to send a ${method} request`);
    this.name = "ReadOnlyViolation";
  }
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Throws unless the method is GET. Called before every fetch. */
export function assertReadOnly(method) {
  const m = String(method ?? "GET").toUpperCase();
  if (!READ_ONLY_METHODS.includes(m)) throw new ReadOnlyViolation(m);
  return m;
}

/** Replaces every occurrence of each secret, and anything that looks like a bearer token, with [REDACTED]. */
export function redact(text, secrets = []) {
  let out = String(text ?? "");
  for (const s of secrets) {
    if (typeof s === "string" && s.length >= 4) out = out.split(s).join("[REDACTED]");
  }
  return out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]");
}

/** Pulls a short, human-readable message out of a provider error body without echoing the body. */
function errorMessage(body) {
  if (!body || typeof body !== "object") return "";
  if (Array.isArray(body.errors) && body.errors[0]?.message) return String(body.errors[0].message); // Cloudflare
  if (body.error?.message) return String(body.error.message); // Vercel
  if (typeof body.message === "string") return body.message; // Supabase
  return "";
}

/**
 * A GET-only JSON client for one provider.
 * @param {object} o
 * @param {string} o.baseUrl   e.g. https://api.supabase.com
 * @param {string} o.token     bearer token, from an environment variable
 * @param {Function} [o.fetchImpl]  defaults to the global fetch; tests pass a fake
 */
export function createClient({ baseUrl, token, fetchImpl = globalThis.fetch }) {
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" || !ALLOWED_HOSTS.includes(base.hostname)) {
    throw new Error(`refusing to send a token to ${base.origin}: not an allowed provider API host`);
  }
  const secrets = [token];

  /** Low-level guarded request. Exported on the client so the guard itself can be tested. */
  async function request(path, init = {}) {
    const method = assertReadOnly(init.method);
    if ("body" in init && init.body != null) throw new ReadOnlyViolation(`${method} with a body`);
    const url = new URL(path, base);
    if (url.origin !== base.origin) throw new Error("refusing to follow a path to another host");
    return fetchImpl(url.toString(), {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error", // a redirect could carry the token elsewhere
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  /** GET path and parse JSON. Throws ApiError with a redacted message on any non-2xx status. */
  async function getJson(path) {
    let res;
    try {
      res = await request(path);
    } catch (e) {
      if (e instanceof ReadOnlyViolation) throw e;
      throw new ApiError(redact(`GET ${path} failed: ${e?.message ?? e}`, secrets), 0);
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const msg = errorMessage(body).slice(0, 200);
      throw new ApiError(redact(`GET ${path} returned ${res.status}${msg ? `: ${msg}` : ""}`, secrets), res.status);
    }
    if (body === null) throw new ApiError(redact(`GET ${path} returned a body that is not JSON`, secrets), res.status);
    return body;
  }

  return { request, getJson, redact: (t) => redact(t, secrets) };
}
