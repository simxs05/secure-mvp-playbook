/**
 * Fixed-window rate limit in D1 (strongly consistent, unlike KV).
 * Key it per IP AND per email for signup forms. Hash personal identifiers (emails) in keys.
 * Known trade-off: a fixed window allows up to 2x the limit across a window boundary.
 * Use a sliding window if that matters for the endpoint.
 * `window` stores the window's start time in epoch seconds, so rows from windows of different sizes
 * (10 minutes, 1 hour, 1 day) can all be purged by age with one comparison.
 */
export async function rateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowS: number,
  nowS = Math.floor(Date.now() / 1000),
): Promise<{ allowed: boolean; remaining: number }> {
  const window = Math.floor(nowS / windowS) * windowS;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window, count) VALUES (?1, ?2, 1)
       ON CONFLICT (key, window) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(key, window)
    .first<{ count: number }>();
  const count = row?.count ?? limit + 1;
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}

/**
 * Deletes windows that started more than olderThanS ago. Run from the daily retention cron (retention.ts):
 * old windows are useless and keys can contain identifiers. olderThanS must be longer than the largest
 * window in use, or a live window would be reset. Returns the number of rows deleted.
 */
export async function purgeRateLimits(db: D1Database, olderThanS: number, nowS = Math.floor(Date.now() / 1000)): Promise<number> {
  const res = await db.prepare("DELETE FROM rate_limits WHERE window < ?1").bind(nowS - olderThanS).run();
  return res.meta.changes ?? 0;
}

/** Expands an IPv6 address to 8 groups of 4 hex digits. Returns null if it isn't one. */
function expandIpv6(raw: string): string[] | null {
  let h = raw.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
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
  const groups = [...head, ...Array(fill).fill("0"), ...tail];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.padStart(4, "0"));
}

/**
 * The rate-limit bucket for a client address. IPv4: the address. IPv6: its /64 prefix, because one
 * customer (a home router, a phone, a cloud VM) usually gets a whole /64 and can pick a new address in it
 * for every request; keying on the full address would give an attacker 2^64 fresh buckets.
 */
export function ipBucket(ip: string): string {
  if (!ip.includes(":")) return ip;
  const g = expandIpv6(ip);
  return g ? `${g.slice(0, 4).join(":")}::/64` : ip.toLowerCase();
}

/**
 * The rate-limit bucket for an email address: lower-cased, with any "+tag" removed from the local part
 * (and, for Gmail, the dots that Gmail ignores), so victim+1@x and victim+2@x count as one inbox.
 * Only for counting: store and mail the address exactly as given. Hash the result before using it in a key.
 */
export function emailBucket(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  const local = e.slice(0, at).split("+")[0] || e.slice(0, at);
  const domain = e.slice(at + 1).replace(/\.$/, "");
  if (domain === "gmail.com" || domain === "googlemail.com") return `${local.replace(/\./g, "")}@gmail.com`;
  return `${local}@${domain}`;
}
