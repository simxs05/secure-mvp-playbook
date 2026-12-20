/**
 * Fixed-window rate limit in D1 (strongly consistent, unlike KV).
 * Key it per IP AND per email for signup forms.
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
