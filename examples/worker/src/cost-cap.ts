/**
 * Check the daily budget BEFORE a paid call (AI, enrichment), then record the real cost after.
 * Fails closed: if the check can't run, the paid call doesn't either.
 */
export async function withinDailyBudget(db: D1Database, capUsd: number, estimateUsd: number, day = new Date().toISOString().slice(0, 10)): Promise<boolean> {
  const row = await db.prepare("SELECT COALESCE(SUM(usd), 0) AS spent FROM spend WHERE day = ?1").bind(day).first<{ spent: number }>();
  if (!row) return false;
  return row.spent + estimateUsd <= capUsd;
}

export async function recordSpend(db: D1Database, usd: number, label: string, day = new Date().toISOString().slice(0, 10)): Promise<void> {
  await db.prepare("INSERT INTO spend (day, usd, label, at) VALUES (?1, ?2, ?3, ?4)").bind(day, usd, label, Date.now()).run();
}
