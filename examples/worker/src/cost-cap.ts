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

/**
 * After the call, record the difference between the real cost and the estimate (can be negative).
 *
 * This is never refused, even past the cap: the money is already spent, and hiding it would let MORE
 * calls through. The cap is only as good as the estimate, so reserve the WORST case (input tokens plus the
 * full max_tokens, at list price) and let this give back what was not used.
 */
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

/** reconcileSpend, plus an alert when the real total has passed the cap: the estimate was too low. */
export async function reconcileSpendOrAlert(env: Env, capUsd: number, deltaUsd: number, label: string, day = new Date().toISOString().slice(0, 10)): Promise<void> {
  await reconcileSpend(env.DB, deltaUsd, label, day);
  if (deltaUsd <= 0) return;
  const row = await env.DB.prepare("SELECT COALESCE(SUM(usd), 0) AS total FROM spend WHERE day = ?1").bind(day).first<{ total: number }>();
  if ((row?.total ?? 0) > capUsd) await alert(env, "cost_cap", { label, capUsd, day, reason: "estimate_too_low" });
}

/** Label for free-tier spend. Use the same label for the reservation and for reconcileSpend. */
export const freeLabel = (feature: string): string => `free:${feature}`;

/**
 * Reserve budget for a user on a free plan or trial. All free users TOGETHER share freeCapUsd, inside the
 * total cap. So someone with 20 free accounts can use up the free share, but never the paying customers'.
 * Read the plan from your own database, never from the request.
 */
export async function reserveFreeBudgetOrAlert(
  env: Env, capUsd: number, freeCapUsd: number, estimateUsd: number, feature: string, day = new Date().toISOString().slice(0, 10),
): Promise<boolean> {
  const label = freeLabel(feature);
  const res = await env.DB.prepare(
    `INSERT INTO spend (day, usd, label, at)
     SELECT ?1, ?2, ?3, ?4
     WHERE (SELECT COALESCE(SUM(usd), 0) FROM spend WHERE day = ?1) + ?2 <= ?5
       AND (SELECT COALESCE(SUM(usd), 0) FROM spend WHERE day = ?1 AND substr(label, 1, 5) = 'free:') + ?2 <= ?6`,
  ).bind(day, estimateUsd, label, Date.now(), capUsd, freeCapUsd).run();
  if (res.meta.changes === 1) return true;
  await alert(env, "cost_cap", { label, capUsd, freeCapUsd, day });
  return false;
}
