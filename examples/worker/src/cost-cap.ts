/**
 * Reserve budget BEFORE a paid call (AI, enrichment), atomically.
 * A single INSERT ... SELECT ... WHERE statement checks and records in one step, so 50 parallel
 * requests can't all read "under budget" and then all spend (a check-then-act race).
 * Returns false (fail closed) when the reservation would exceed the cap.
 */
export async function reserveBudget(
  db: D1Database,
  capUsd: number,
  estimateUsd: number,
  label: string,
  day = new Date().toISOString().slice(0, 10),
): Promise<boolean> {
  const res = await db
    .prepare(
      `INSERT INTO spend (day, usd, label, at)
       SELECT ?1, ?2, ?3, ?4
       WHERE (SELECT COALESCE(SUM(usd), 0) FROM spend WHERE day = ?1) + ?2 <= ?5`,
    )
    .bind(day, estimateUsd, label, Date.now(), capUsd)
    .run();
  return res.meta.changes === 1;
}

/** After the call, record the difference between the real cost and the estimate (can be negative). */
export async function reconcileSpend(db: D1Database, deltaUsd: number, label: string, day = new Date().toISOString().slice(0, 10)): Promise<void> {
  if (deltaUsd === 0) return;
  await db.prepare("INSERT INTO spend (day, usd, label, at) VALUES (?1, ?2, ?3, ?4)").bind(day, deltaUsd, `${label}:reconcile`, Date.now()).run();
}
