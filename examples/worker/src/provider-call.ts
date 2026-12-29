/**
 * One outbound call with a timeout, few retries, jitter and a deadline (docs/32, "Every outbound call").
 * Retry in ONE layer: if your SDK already retries, turn that off or don't use this.
 */
export interface CallOptions { timeoutMs: number; deadlineMs: number; tries: number; idempotent: boolean }

const RETRY = new Set([408, 429, 500, 502, 503, 504, 529]);
const MAX_ERROR_BODY = 64 * 1024;

/** Codes that mean "the money ran out". Waiting a second does not bring it back. */
const SPEND_LIMIT = new Set([
  "enforced_spend_limit_reached", // Anthropic: error.details.error_code
  "organization_spend_limit_exceeded", "project_spend_limit_exceeded", "api_key_spend_limit_exceeded", // OpenAI: error.code
  "insufficient_quota", // OpenAI: error.type or error.code
]);

/** Retry-After is either seconds or an HTTP date (RFC 9110, section 10.2.3). Returns milliseconds, 0 if absent or invalid. */
export function retryAfterMs(value: string | null, now = Date.now()): number {
  const v = value?.trim() ?? "";
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  // Only the HTTP-date shapes: Date.parse alone would accept "-5" or "1.5" as dates.
  if (!/^[A-Za-z]{3,9},? /.test(v)) return 0;
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, at - now) : 0;
}

/** True for a 429 that is a spending limit and not a rate limit. Reads a copy, so the caller keeps the body. */
export async function isSpendLimit(res: Response): Promise<boolean> {
  if (res.status !== 429 || Number(res.headers.get("content-length") ?? 0) > MAX_ERROR_BODY) return false;
  try {
    const body = (await res.clone().json()) as { error?: { code?: unknown; type?: unknown; details?: { error_code?: unknown } } } | null;
    const e = body?.error;
    return [e?.code, e?.type, e?.details?.error_code].some((c) => typeof c === "string" && SPEND_LIMIT.has(c));
  } catch {
    return false; // not JSON: treat it as an ordinary rate limit
  }
}

export async function callProvider(
  url: string, init: RequestInit, o: CallOptions,
  deps: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<unknown>; now?: () => number; random?: () => number } = {},
): Promise<Response> {
  const send = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const stopAt = now() + o.deadlineMs;
  for (let attempt = 1; ; attempt++) {
    const left = stopAt - now();
    if (left <= 0) throw new Error("provider deadline exceeded");
    let res: Response | undefined;
    let failure: unknown;
    try {
      res = await send(url, { ...init, signal: AbortSignal.timeout(Math.min(o.timeoutMs, left)) });
      if (!RETRY.has(res.status) || (await isSpendLimit(res))) return res; // alert on a spend limit, don't retry it
    } catch (e) {
      failure = e;
    }
    const cap = Math.min(8_000, 250 * 2 ** attempt);
    const wait = retryAfterMs(res?.headers.get("retry-after") ?? null, now()) + random() * cap; // jitter on top of the server's hint
    if (!o.idempotent || attempt >= o.tries || now() + wait >= stopAt) {
      if (res) return res; // the caller handles the status
      throw failure;
    }
    await res?.body?.cancel();
    await sleep(wait);
  }
}
