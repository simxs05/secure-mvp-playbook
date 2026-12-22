/**
 * Size-capped body reading for every endpoint that accepts a body before authenticating the sender.
 *
 * Content-Length can be missing (chunked uploads) or wrong, so it is only a fast first check. The real
 * check counts bytes as they arrive and stops pulling the stream (and cancels it) as soon as the limit
 * is passed, so an attacker can't make the Worker buffer megabytes before it says no.
 * `req.text()`, `req.json()` and `req.arrayBuffer()` read the whole body first: never call them on
 * an unauthenticated request.
 */

/** Reads at most `limit` bytes. Returns null when the body is (or declares itself) larger. */
export async function readLimitedBytes(req: Request, limit: number): Promise<Uint8Array | null> {
  const declared = Number(req.headers.get("Content-Length") ?? "0");
  if (!Number.isFinite(declared) || declared > limit) {
    await req.body?.cancel().catch(() => {});
    return null;
  }
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return all;
}

/** readLimitedBytes, decoded as UTF-8. Returns null when the body is larger than `limit` bytes. */
export async function readLimitedText(req: Request, limit: number): Promise<string | null> {
  const bytes = await readLimitedBytes(req, limit);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}
