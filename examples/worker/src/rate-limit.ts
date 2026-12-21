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
