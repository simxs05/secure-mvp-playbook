/**
 * The gate between a model and your tools (docs/09-ai-features.md, "Tool calls").
 *
 * A model's tool call is a proposal written by text you do not control: the user, a retrieved document,
 * an email, a web page. Assume a prompt injection has already succeeded and make the gate hold anyway:
 *
 *  1. Allowlist: only tools in TOOLS exist. Anything else is "unknown_tool".
 *  2. Schema: arguments must match the tool's spec exactly. Unknown keys, wrong types, over-long strings
 *     are rejected, never repaired.
 *  3. No secrets in arguments: known secret values and common key formats or env markers are refused, so
 *     a hijacked model cannot copy a credential into a URL, an email or a search query.
 *  4. Side effects need a human: a tool with sideEffect: true runs only with an approval token that the
 *     server minted after the signed-in user approved this exact call (tool and arguments) in the UI.
 *     The token is an HMAC bound to tenant, user, tool, arguments and an expiry, so it cannot be reused
 *     for a different recipient or body.
 *  5. SSRF: URL arguments must be https on port 443, to a public host name (no IP literals in private,
 *     loopback, link-local or metadata ranges, no localhost or internal names), optionally from an
 *     allowlist, and the fetch never follows redirects.
 *  6. Output: anything the model or a tool returns is escaped before it is rendered, and Markdown images
 *     are dropped so a reply cannot make the browser call an attacker's URL.
 *
 * WebCrypto only and no runtime imports: this file also runs under plain Node for tests/adversarial.
 */

export type ArgSpec =
  | { type: "string"; maxLength: number; required?: boolean; format?: "https-url" | "email" }
  | { type: "integer"; min: number; max: number; required?: boolean }
  | { type: "boolean"; required?: boolean };

export interface ToolDef {
  description: string;
  /** true for anything that sends, writes, pays, deletes or publishes. Needs a human approval token. */
  sideEffect: boolean;
  args: Record<string, ArgSpec>;
}

/** The allowlist. A drafting assistant gets read tools and one send tool behind approval, nothing else. */
export const TOOLS: Record<string, ToolDef> = {
  search_docs: {
    description: "Search the current tenant's documents.",
    sideEffect: false,
    args: { query: { type: "string", maxLength: 500, required: true }, k: { type: "integer", min: 1, max: 10 } },
  },
  fetch_url: {
    description: "Fetch a public https page.",
    sideEffect: false,
    args: { url: { type: "string", maxLength: 2048, required: true, format: "https-url" } },
  },
  draft_reply: {
    description: "Save a draft reply for a human to review.",
    sideEffect: false,
    args: { body: { type: "string", maxLength: 8000, required: true } },
  },
  send_email: {
    description: "Send an email. Requires approval.",
    sideEffect: true,
    args: {
      to: { type: "string", maxLength: 254, required: true, format: "email" },
      subject: { type: "string", maxLength: 200, required: true },
      body: { type: "string", maxLength: 8000, required: true },
    },
  },
};

export type GateError =
  | "malformed_call"
  | "unknown_tool"
  | "invalid_args"
  | "secret_in_args"
  | "ssrf_blocked"
  | "approval_required"
  | "approval_invalid";

export type GateResult = { ok: true; tool: string; args: Record<string, unknown>; sideEffect: boolean } | { ok: false; error: GateError; detail?: string };

export interface GateContext {
  tenantId: string;
  userId: string;
  /** Secret for approval tokens (from the secret store). Required to run any side-effect tool. */
  approvalKey?: string;
  /** The approval token sent with the request, if the user approved this call. */
  approval?: string;
  /** Secret values that must never appear in arguments (API keys the server holds, for example). */
  secrets?: string[];
  /** If set, fetch_url may only reach these host names. */
  allowedHosts?: string[];
  now?: number;
}

export const APPROVAL_TTL_MS = 5 * 60 * 1000;
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,}$/;

/** Common secret formats and environment markers. Best effort: known secret values are checked exactly too. */
const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}/, // OpenAI and Anthropic style keys
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/, // Stripe
  /\bwhsec_[A-Za-z0-9+/=]{10,}/, // webhook secrets
  /\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/, // GitHub
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access key id
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/, // Slack
  /\bsmp_[0-9a-f]{12}_[A-Za-z0-9_-]{20,}/, // this example's own API keys
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, // JWT
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/i,
  /\bprocess\.env\b|\bimport\.meta\.env\b|\bDeno\.env\b/,
  /\$\{?[A-Z][A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASS)\}?/,
];

/** Parses a model's tool call from JSON text. Rejects anything that is not { tool, args }. */
export function parseToolCall(text: string): { tool: string; args: Record<string, unknown> } | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "tool" && k !== "args")) return null;
  if (typeof o.tool !== "string" || !o.args || typeof o.args !== "object" || Array.isArray(o.args)) return null;
  return { tool: o.tool, args: o.args as Record<string, unknown> };
}

/** Returns the first problem with the arguments, or null. Unknown keys are an error, not ignored. */
export function validateArgs(def: ToolDef, args: Record<string, unknown>): string | null {
  for (const key of Object.keys(args)) if (!Object.prototype.hasOwnProperty.call(def.args, key)) return `unknown argument ${key}`;
  for (const [key, spec] of Object.entries(def.args)) {
    const v = args[key];
    if (v === undefined) {
      if (spec.required) return `missing ${key}`;
      continue;
    }
    if (spec.type === "string") {
      if (typeof v !== "string") return `${key} must be a string`;
      if (v.length > spec.maxLength) return `${key} too long`;
      if (spec.format === "email" && !EMAIL_RE.test(v)) return `${key} must be an email address`;
    } else if (spec.type === "integer") {
      if (typeof v !== "number" || !Number.isInteger(v) || v < spec.min || v > spec.max) return `${key} out of range`;
    } else if (typeof v !== "boolean") return `${key} must be a boolean`;
  }
  return null;
}

/** True when any string in the arguments contains a known secret value, a key format or an env marker. */
export function containsSecret(args: Record<string, unknown>, secrets: string[] = []): boolean {
  const strings: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") strings.push(v);
    else if (v && typeof v === "object") for (const x of Object.values(v)) walk(x);
  };
  walk(args);
  return strings.some((s) => secrets.some((secret) => secret.length >= 8 && s.includes(secret)) || SECRET_PATTERNS.some((re) => re.test(s)));
}

// ---------- SSRF ----------

function ipv4Blocked(host: string): boolean {
  const p = host.split(".").map(Number);
  const [a, b] = p;
  return (
    a === 0 || // "this network"
    a === 10 || // private
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local, including cloud metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 0 && p[2] === 0) || // IETF protocol assignments
    (a === 192 && b === 168) || // private
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast, reserved, broadcast
  );
}

const BLOCKED_NAMES = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$|^metadata(\.google\.internal)?$/i;

/**
 * Checks a URL a model wants the server to fetch. The WHATWG URL parser normalises tricks like
 * http://2852039166/ or http://0xA9FEA9FE/ to 169.254.169.254 before the check runs.
 * Host names are not resolved here: Workers cannot see the resolved address, so name-based SSRF
 * (a public name pointing at a private IP) is handled by `allowedHosts`. Use it in production.
 */
export function checkFetchUrl(raw: string, allowedHosts?: string[]): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "not a URL" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "only https is allowed" };
  if (url.username || url.password) return { ok: false, reason: "credentials in URL" };
  if (url.port !== "" && url.port !== "443") return { ok: false, reason: "only port 443 is allowed" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) return { ok: false, reason: "IPv6 literals are not allowed" };
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    if (ipv4Blocked(host)) return { ok: false, reason: "private, loopback, link-local or reserved address" };
  } else if (!host.includes(".") || BLOCKED_NAMES.test(host)) return { ok: false, reason: "internal host name" };
  if (allowedHosts && !allowedHosts.map((h) => h.toLowerCase()).includes(host)) return { ok: false, reason: "host not on the allowlist" };
  return { ok: true, url };
}

/**
 * Fetches for the fetch_url tool: URL checked first, redirects never followed (a 3xx is an error, since
 * the Location could point anywhere), response capped in size.
 */
export async function fetchForTool(
  raw: string,
  opts: { allowedHosts?: string[]; maxBytes?: number; fetcher?: typeof fetch } = {},
): Promise<{ ok: true; status: number; text: string } | { ok: false; error: string }> {
  const checked = checkFetchUrl(raw, opts.allowedHosts);
  if (!checked.ok) return { ok: false, error: `ssrf_blocked: ${checked.reason}` };
  const res = await (opts.fetcher ?? fetch)(checked.url.toString(), { redirect: "manual", headers: { accept: "text/html, text/plain" } });
  if (res.status >= 300 && res.status < 400) return { ok: false, error: "redirect_refused" };
  const max = opts.maxBytes ?? 256 * 1024;
  const buf = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder().decode(buf.subarray(0, max));
  return { ok: true, status: res.status, text };
}

// ---------- approval tokens ----------

/** Stable JSON: keys sorted, so the same call always produces the same bytes. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

const b64url = (buf: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const hmacKey = (secret: string): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

const approvalPayload = (ctx: { tenantId: string; userId: string }, tool: string, args: Record<string, unknown>, exp: number): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(canonical({ v: 1, tenantId: ctx.tenantId, userId: ctx.userId, tool, args, exp }));

/**
 * Mints an approval token. Call it only from the handler of the user's own "Approve" click (session +
 * CSRF checked), after showing them the exact tool and arguments. Record the approval in the audit log.
 */
export async function mintApproval(
  secret: string,
  ctx: { tenantId: string; userId: string },
  tool: string,
  args: Record<string, unknown>,
  now = Date.now(),
): Promise<string> {
  const exp = now + APPROVAL_TTL_MS;
  const mac = await crypto.subtle.sign("HMAC", await hmacKey(secret), approvalPayload(ctx, tool, args, exp));
  return `${exp}.${b64url(mac)}`;
}

async function approvalValid(secret: string, token: string, ctx: GateContext, tool: string, args: Record<string, unknown>, now: number): Promise<boolean> {
  const m = /^(\d{13,16})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(now < exp)) return false;
  const mac = fromB64url(m[2]);
  if (!mac) return false;
  return crypto.subtle.verify("HMAC", await hmacKey(secret), mac, approvalPayload(ctx, tool, args, exp));
}

/**
 * Decides whether a proposed tool call may run. `call` is untrusted: parsed model output.
 * On ok: true, run the tool with the returned args (and for fetch_url, through fetchForTool).
 */
export async function gateToolCall(call: unknown, ctx: GateContext): Promise<GateResult> {
  if (!call || typeof call !== "object") return { ok: false, error: "malformed_call" };
  const { tool, args } = call as { tool?: unknown; args?: unknown };
  if (typeof tool !== "string" || !args || typeof args !== "object" || Array.isArray(args)) return { ok: false, error: "malformed_call" };
  if (!Object.prototype.hasOwnProperty.call(TOOLS, tool)) return { ok: false, error: "unknown_tool", detail: tool.slice(0, 64) };
  const def = TOOLS[tool];
  const a = args as Record<string, unknown>;
  const problem = validateArgs(def, a);
  if (problem) return { ok: false, error: "invalid_args", detail: problem };
  if (containsSecret(a, ctx.secrets)) return { ok: false, error: "secret_in_args" };
  for (const [key, spec] of Object.entries(def.args)) {
    if (spec.type === "string" && spec.format === "https-url" && typeof a[key] === "string") {
      const checked = checkFetchUrl(a[key] as string, ctx.allowedHosts);
      if (!checked.ok) return { ok: false, error: "ssrf_blocked", detail: checked.reason };
    }
  }
  if (def.sideEffect) {
    if (!ctx.approval) return { ok: false, error: "approval_required" };
    if (!ctx.approvalKey || !(await approvalValid(ctx.approvalKey, ctx.approval, ctx, tool, a, ctx.now ?? Date.now()))) {
      return { ok: false, error: "approval_invalid" };
    }
  }
  return { ok: true, tool, args: a, sideEffect: def.sideEffect };
}

// ---------- rendering ----------

/** Escapes text for an HTML text node or a quoted attribute. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * Turns model or tool output into safe HTML: Markdown images are removed (a reply must not make the
 * browser load an attacker's URL with data in the query string), then everything is escaped, then line
 * breaks become <br>. No HTML from the model survives as markup.
 */
export function renderModelOutput(text: string): string {
  const noImages = String(text).replace(/!\[[^\]]*\]\([^)]*\)/g, "[image removed]");
  return escapeHtml(noImages).replace(/\r?\n/g, "<br>");
}
