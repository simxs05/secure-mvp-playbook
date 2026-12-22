/**
 * Upload validation (docs/feature-threats/file-uploads.md).
 *
 *  - Size: the declared Content-Length is checked first, then the body is read as a stream and abandoned
 *    as soon as it passes the cap, so a lying client can't make the Worker buffer a huge file.
 *  - Type: decided by the file's first bytes (magic bytes) against a short allowlist, and the filename's
 *    extension must match that type. The browser's Content-Type is ignored: the client chooses it.
 *  - SVG and HTML are not on the allowlist: both can carry script that runs on your origin.
 *  - Storage: a random key, never the user's filename (no path traversal, no overwrites, no guessing).
 *  - Download: served as an attachment with the sniffed type, nosniff and a sandboxing CSP, and the
 *    original name encoded per RFC 6266 / RFC 8187 so it can't inject header parameters.
 * Serve uploads from a separate origin (a storage bucket domain) too; that is configuration, not code.
 */
import { randomToken } from "./crypto";
import { SECURITY_HEADERS } from "./headers";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface Kind {
  mime: string;
  ext: string;
  exts: string[];
  magic: (b: Uint8Array) => boolean;
}

const starts = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The allowlist. Add a type only with its signature and a test. */
export const ALLOWED_TYPES: Kind[] = [
  { mime: "image/png", ext: "png", exts: ["png"], magic: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mime: "image/jpeg", ext: "jpg", exts: ["jpg", "jpeg"], magic: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  { mime: "image/gif", ext: "gif", exts: ["gif"], magic: (b) => starts(b, ascii("GIF87a")) || starts(b, ascii("GIF89a")) },
  { mime: "image/webp", ext: "webp", exts: ["webp"], magic: (b) => starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8) },
  { mime: "application/pdf", ext: "pdf", exts: ["pdf"], magic: (b) => starts(b, ascii("%PDF-")) },
];

/** Returns the allowlisted type the bytes really are, or null. */
export function sniffType(bytes: Uint8Array): Kind | null {
  return ALLOWED_TYPES.find((k) => k.magic(bytes)) ?? null;
}

export type UploadError = "too_large" | "empty" | "type_not_allowed" | "extension_mismatch";
export type UploadCheck = { ok: true; key: string; mime: string; ext: string; size: number; originalName: string } | { ok: false; error: UploadError };

/** Validates bytes you already hold (after readUploadBody). Returns the storage key to use. */
export function validateUpload(bytes: Uint8Array, declaredName: string, maxBytes = MAX_UPLOAD_BYTES): UploadCheck {
  if (bytes.length === 0) return { ok: false, error: "empty" };
  if (bytes.length > maxBytes) return { ok: false, error: "too_large" };
  const kind = sniffType(bytes);
  if (!kind) return { ok: false, error: "type_not_allowed" };
  const ext = (declaredName.split(/[\\/]/).pop() ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (!kind.exts.includes(ext)) return { ok: false, error: "extension_mismatch" };
  // Random key: the user's name is kept only as display metadata, never as a path.
  return { ok: true, key: `uploads/${randomToken(16)}.${kind.ext}`, mime: kind.mime, ext: kind.ext, size: bytes.length, originalName: declaredName };
}

/**
 * Reads a request body with a hard cap. Returns null if the declared or actual size is over the cap;
 * stops reading at the first chunk past it.
 */
export async function readUploadBody(req: Request, maxBytes = MAX_UPLOAD_BYTES): Promise<Uint8Array | null> {
  const declared = Number(req.headers.get("Content-Length") ?? "0");
  if (!Number.isFinite(declared) || declared > maxBytes) return null;
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Replaces lone UTF-16 surrogates with U+FFFD (what String.prototype.toWellFormed does), so encodeURIComponent can't throw. */
export function wellFormed(s: string): string {
  return s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD");
}

/**
 * Content-Disposition with a safe ASCII fallback and an RFC 8187 `filename*` for the real name.
 * Quotes, backslashes, control characters and path separators can't survive into the header.
 */
export function contentDisposition(originalName: string): string {
  // wellFormed after slice: a cut can split a surrogate pair, and a lone surrogate makes encodeURIComponent throw (a 500).
  const base = wellFormed((String(originalName).split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 150)) || "download";
  const fallback = base.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_");
  const encoded = encodeURIComponent(base).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/** Headers for serving a stored upload. `mime` must be the sniffed type saved at upload time. */
export function downloadHeaders(mime: string, originalName: string): Record<string, string> {
  if (!ALLOWED_TYPES.some((k) => k.mime === mime)) mime = "application/octet-stream";
  return {
    ...SECURITY_HEADERS,
    "Content-Type": mime,
    "Content-Disposition": contentDisposition(originalName),
    "X-Content-Type-Options": "nosniff",
    // Even if a browser renders it inline, nothing in it can run or reach your origin.
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, no-store",
  };
}
