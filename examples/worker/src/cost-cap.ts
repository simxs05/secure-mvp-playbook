import type { Env } from "./env";
import { alert } from "./observability";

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

/**
 * reserveBudget, plus an alert the first time a call is refused at the cap (then at most once per
 * cooldown). Use this one in request handlers: a refused AI call is either an abuse attempt or a
 * cap that is too low, and someone should know either way.
 */
export async function reserveBudgetOrAlert(env: Env, capUsd: number, estimateUsd: number, label: string, day?: string): Promise<boolean> {
  const ok = await reserveBudget(env.DB, capUsd, estimateUsd, label, day);
  if (!ok) await alert(env, "cost_cap", { label, capUsd, day: day ?? new Date().toISOString().slice(0, 10) });
  return ok;
}
