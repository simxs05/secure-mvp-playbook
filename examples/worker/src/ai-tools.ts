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
 *     The token is an HMAC bound to tenant, user, tool, arguments, an expiry and a random id (jti), so it
 *     cannot be reused for a different recipient or body, and it is single use: the gate claims the jti
 *     atomically through `consumeApproval` (d1ApprovalConsumer below) and refuses a token seen before.
 *  5. SSRF: URL arguments must be https on port 443, to a public host name (no IP literals in private,
 *     loopback, link-local or metadata ranges, no localhost or internal names), on an allowlist of hosts.
 *     With no allowlist the check fails closed, unless the clearly named dev-only opt-out
 *     `allowAnyHostInDevelopment: true` is set. Before fetching, fetchForTool resolves the name over
 *     DNS-over-HTTPS and refuses private, loopback, link-local or metadata answers. Redirects are never
 *     followed.
 *  6. Output: anything the model or a tool returns is escaped before it is rendered, and Markdown images
 *     (inline, reference-style and their link definitions) are dropped so a reply cannot make the browser
 *     call an attacker's URL. renderModelOutput's result is final HTML: never feed it, or the raw model
 *     text, to a Markdown renderer, which would turn link definitions and autolinks back into requests.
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
  /** fetch_url may only reach these host names. Required: with no allowlist every URL is refused. */
  allowedHosts?: string[];
  /** Dev-only opt-out of the allowlist. Never set this in production; the address checks still apply. */
  allowAnyHostInDevelopment?: boolean;
  /**
   * Claims an approval's id (jti) exactly once, atomically. Returns true only for the first claim.
   * Required to run any side-effect tool: without it every approval is refused (fail closed).
   * Use d1ApprovalConsumer(env.DB) in a Worker.
   */
  consumeApproval?: (jti: string, expiresAt: number) => Promise<boolean>;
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

/** Expands an IPv6 address to its 8 16-bit groups. Returns null when it isn't one. */
function ipv6Groups(raw: string): number[] | null {
  let h = raw.toLowerCase().replace(/^\[|\]$/g, "");
  if (h.includes("%")) return null; // zone ids: never a public address
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (v4) {
    const n = v4.slice(1).map(Number);
    if (n.some((x) => x > 255)) return null;
    h = h.slice(0, v4.index) + ((n[0] << 8) | n[1]).toString(16) + ":" + ((n[2] << 8) | n[3]).toString(16);
  }
  const halves = h.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array<string>(fill).fill("0"), ...tail];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

const v4From = (hi: number, lo: number): string => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

function ipv6Blocked(raw: string): boolean {
  const g = ipv6Groups(raw);
  if (!g) return true; // not parseable: fail closed
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g;
  const zeroTo = (n: number) => g.slice(0, n).every((x) => x === 0);
  if (zeroTo(6)) return true; // ::/96: unspecified, loopback and deprecated IPv4-compatible (::a.b.c.d)
  if (zeroTo(5) && g5 === 0xffff) return ipv4Blocked(v4From(g6, g7)); // IPv4-mapped ::ffff:a.b.c.d
  if (zeroTo(4) && g4 === 0xffff && g5 === 0) return true; // IPv4-translated ::ffff:0:a.b.c.d
  if (g0 === 0x64 && g1 === 0xff9b) return true; // NAT64 64:ff9b::/96 and 64:ff9b:1::/48, can map to any IPv4
  if (g0 === 0x2002) return ipv4Blocked(v4From(g1, g2)); // 6to4 2002::/16 embeds an IPv4 address
  if (g0 === 0x2001 && g1 === 0) return true; // Teredo 2001::/32 tunnels to an embedded IPv4 address
  if (g0 === 0x2001 && g1 === 0xdb8) return true; // documentation
  if (g0 === 0x100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // discard-only 100::/64
  return (
    (g0 & 0xfe00) === 0xfc00 || // unique local fc00::/7, including the AWS metadata endpoint fd00:ec2::254
    (g0 & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (g0 & 0xffc0) === 0xfec0 || // old site-local fec0::/10
    (g0 & 0xff00) === 0xff00 // multicast
  );
}

/** True when a resolved address (IPv4 or IPv6, as text) is private, loopback, link-local, metadata or reserved. */
export function addressBlocked(addr: string): boolean {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(addr)) return ipv4Blocked(addr);
  if (addr.includes(":")) return ipv6Blocked(addr);
  return true; // not an address at all: fail closed
}

const BLOCKED_NAMES = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$|^metadata(\.google\.internal)?$/i;

/** Who may be fetched. With no allowedHosts, nothing is, unless the dev-only opt-out is set. */
export interface FetchPolicy {
  allowedHosts?: string[];
  /** Dev-only: allow any public host when no allowlist is configured. Never set this in production. */
  allowAnyHostInDevelopment?: boolean;
}

/**
 * Checks a URL a model wants the server to fetch. The WHATWG URL parser normalises tricks like
 * http://2852039166/ or http://0xA9FEA9FE/ to 169.254.169.254 before the check runs.
 * Fails closed: if no allowedHosts list is configured, every URL is refused, so copying this code
 * without configuring it is safe. Host names are not resolved here; fetchForTool does that.
 */
export function checkFetchUrl(raw: string, policy: FetchPolicy = {}): { ok: true; url: URL } | { ok: false; reason: string } {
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
  const allowed = policy.allowedHosts ?? [];
  if (allowed.length === 0 && policy.allowAnyHostInDevelopment !== true) return { ok: false, reason: "no allowedHosts configured (fail closed)" };
  if (allowed.length > 0 && !allowed.map((h) => h.toLowerCase()).includes(host)) return { ok: false, reason: "host not on the allowlist" };
  return { ok: true, url };
}

/** Resolves a host name to its addresses. Throws or returns [] when it cannot. */
export type Resolver = (host: string) => Promise<string[]>;

/**
 * Default resolver: Cloudflare's DNS-over-HTTPS JSON API (GET https://cloudflare-dns.com/dns-query with
 * accept: application/dns-json, documented at developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/
 * make-api-requests/dns-json/). Asks for A and AAAA records and returns every address in the answers
 * (CNAME records are skipped; the resolver follows them and includes the final A/AAAA records).
 */
export async function dohResolve(host: string, fetcher: typeof fetch = fetch): Promise<string[]> {
  const out: string[] = [];
  for (const type of ["A", "AAAA"]) {
    const res = await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
    });
    if (!res.ok) throw new Error(`DNS lookup failed: HTTP ${res.status}`);
    const body = (await res.json()) as { Status?: number; Answer?: { type: number; data: string }[] };
    if (body.Status !== 0 && body.Status !== 3) throw new Error(`DNS lookup failed: status ${body.Status}`);
    for (const a of body.Answer ?? []) if (a.type === 1 || a.type === 28) out.push(a.data);
  }
  return out;
}

/** Resolves the host and refuses it if it has no address or any address is private, loopback, link-local or metadata. */
export async function checkResolvedHost(host: string, resolver: Resolver = dohResolve): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return addressBlocked(host) ? { ok: false, reason: "private address" } : { ok: true };
  let addrs: string[];
  try {
    addrs = await resolver(host);
  } catch {
    return { ok: false, reason: "DNS lookup failed (fail closed)" };
  }
  if (addrs.length === 0) return { ok: false, reason: "host did not resolve (fail closed)" };
  const bad = addrs.find(addressBlocked);
  if (bad) return { ok: false, reason: `host resolves to a private, loopback, link-local or metadata address (${bad})` };
  return { ok: true };
}

/**
 * Fetches for the fetch_url tool: URL checked first (fail closed without allowedHosts), the name resolved
 * and every answer checked, redirects never followed (a 3xx is an error, since the Location could point
 * anywhere), response capped in size.
 *
 * Limit: the runtime's fetch() resolves the name again on its own, so a DNS server that answers
 * differently the second time (DNS rebinding) can still win the race. The allowlist is the control that
 * holds against that; the DNS check catches names that point at private addresses outright.
 */
export async function fetchForTool(
  raw: string,
  opts: FetchPolicy & { maxBytes?: number; fetcher?: typeof fetch; resolver?: Resolver } = {},
): Promise<{ ok: true; status: number; text: string; truncated: boolean } | { ok: false; error: string }> {
  const checked = checkFetchUrl(raw, opts);
  if (!checked.ok) return { ok: false, error: `ssrf_blocked: ${checked.reason}` };
  const resolved = await checkResolvedHost(checked.url.hostname.toLowerCase().replace(/\.$/, ""), opts.resolver);
  if (!resolved.ok) return { ok: false, error: `ssrf_blocked: ${resolved.reason}` };
  const res = await (opts.fetcher ?? fetch)(checked.url.toString(), { redirect: "manual", headers: { accept: "text/html, text/plain" } });
  if (res.status >= 300 && res.status < 400) return { ok: false, error: "redirect_refused" };
  const max = opts.maxBytes ?? 256 * 1024;
  // Stream and stop at the cap: arrayBuffer() would buffer a hostile multi-gigabyte page before slicing it.
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = max - size;
      if (value.byteLength >= room) {
        chunks.push(value.subarray(0, room));
        size += room;
        truncated = value.byteLength > room;
        if (!truncated) {
          const next = await reader.read();
          truncated = !next.done;
        }
        if (truncated) await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      size += value.byteLength;
    }
  }
  const buf = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    buf.set(c, at);
    at += c.byteLength;
  }
  return { ok: true, status: res.status, text: new TextDecoder().decode(buf), truncated };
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

const approvalPayload = (ctx: { tenantId: string; userId: string }, tool: string, args: Record<string, unknown>, exp: number, jti: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(canonical({ v: 2, tenantId: ctx.tenantId, userId: ctx.userId, tool, args, exp, jti }));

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
  const jti = b64url(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const mac = await crypto.subtle.sign("HMAC", await hmacKey(secret), approvalPayload(ctx, tool, args, exp, jti));
  return `${exp}.${jti}.${b64url(mac)}`;
}

/** Checks the MAC and expiry. Returns the token's id and expiry when valid, so the caller can claim it once. */
async function approvalValid(
  secret: string,
  token: string,
  ctx: GateContext,
  tool: string,
  args: Record<string, unknown>,
  now: number,
): Promise<{ jti: string; exp: number } | null> {
  const m = /^(\d{13,16})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return null;
  const exp = Number(m[1]);
  if (!(now < exp)) return null;
  const mac = fromB64url(m[3]);
  if (!mac) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), mac, approvalPayload(ctx, tool, args, exp, m[2]));
  return ok ? { jti: m[2], exp } : null;
}

/** Minimal D1 surface used by d1ApprovalConsumer (so this file has no runtime imports). */
interface ApprovalDb {
  prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<{ meta: { changes?: number } }> } };
}

/**
 * Single-use claim for approval tokens, backed by the used_approvals table (migration 0006). The primary
 * key makes the claim atomic: of two requests replaying the same token, exactly one inserts the row.
 * The retention job deletes rows once their token has expired (a replay after that fails on expiry).
 */
export function d1ApprovalConsumer(db: ApprovalDb): (jti: string, expiresAt: number) => Promise<boolean> {
  return async (jti, expiresAt) => {
    const res = await db.prepare("INSERT INTO used_approvals (jti, expires_at) VALUES (?1, ?2) ON CONFLICT (jti) DO NOTHING").bind(jti, expiresAt).run();
    return res.meta.changes === 1;
  };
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
      const checked = checkFetchUrl(a[key] as string, ctx);
      if (!checked.ok) return { ok: false, error: "ssrf_blocked", detail: checked.reason };
    }
  }
  if (def.sideEffect) {
    if (!ctx.approval) return { ok: false, error: "approval_required" };
    // Fail closed: without a single-use store an approval could be replayed until it expires.
    if (!ctx.approvalKey || !ctx.consumeApproval) return { ok: false, error: "approval_invalid" };
    const valid = await approvalValid(ctx.approvalKey, ctx.approval, ctx, tool, a, ctx.now ?? Date.now());
    // Claimed last, after every other check, so a rejected call never burns the user's approval.
    if (!valid || !(await ctx.consumeApproval(valid.jti, valid.exp))) return { ok: false, error: "approval_invalid" };
  }
  return { ok: true, tool, args: a, sideEffect: def.sideEffect };
}

// ---------- rendering ----------

/** Escapes text for an HTML text node or a quoted attribute. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Alt text with up to two levels of nested brackets: ![a[b[c]]](url). */
const ALT = String.raw`\[(?:[^\[\]]|\[(?:[^\[\]]|\[[^\[\]]*\])*\])*\]`;
const INLINE_IMAGE = new RegExp(String.raw`!${ALT}\((?:[^()]|\([^()]*\))*\)`, "g");
const REFERENCE_IMAGE = new RegExp(String.raw`!${ALT}(?:\[[^\]]*\])?`, "g");
/** Link reference definitions: `[label]: url "title"` on a line of its own (up to 3 spaces of indent). */
const REFERENCE_DEFINITION = /^ {0,3}\[[^\]]+\]:[^\n]*$/gm;

/**
 * Turns model or tool output into safe HTML. Markdown images are removed in every form (inline
 * `![a](u)`, nested alt text `![a[b]](u)`, reference style `![a][r]` / `![a][]` / `![a]`) and link
 * reference definitions (`[r]: https://...`) are removed too, so a reply can't make the browser load an
 * attacker's URL with data in the query string. Then everything is escaped and line breaks become <br>.
 * No HTML from the model survives as markup.
 *
 * The guarantee holds only for this function's output used as HTML as it is. Never pass the result, or
 * the model's raw text, through a Markdown renderer: autolinks and definitions would become requests again.
 */
export function renderModelOutput(text: string): string {
  const noImages = String(text)
    .replace(REFERENCE_DEFINITION, "[link definition removed]")
    .replace(INLINE_IMAGE, "[image removed]")
    .replace(REFERENCE_IMAGE, "[image removed]");
  return escapeHtml(noImages).replace(/\r?\n/g, "<br>");
}
