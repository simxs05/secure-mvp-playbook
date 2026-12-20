/**
 * Fixed-window rate limit in D1 (strongly consistent, unlike KV).
 * Key it per IP AND per email for signup forms. Hash personal identifiers (emails) in keys.
 * Known trade-off: a fixed window allows up to 2x the limit across a window boundary.
 * Use a sliding window if that matters for the endpoint.
 */
export async function rateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowS: number,
  nowS = Math.floor(Date.now() / 1000),
): Promise<{ allowed: boolean; remaining: number }> {
  const window = Math.floor(nowS / windowS);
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

/** Run from a daily cron: old windows are useless and keys can contain identifiers. */
export async function purgeRateLimits(db: D1Database, olderThanS: number, nowS = Math.floor(Date.now() / 1000)): Promise<void> {
  // Windows are stored as window numbers for different sizes; delete rows not touched for a while
  // by comparing against the largest window you use (1 hour here).
  const cutoffWindow = Math.floor((nowS - olderThanS) / 3600);
  await db.prepare("DELETE FROM rate_limits WHERE window < ?1").bind(cutoffWindow).run();
}
