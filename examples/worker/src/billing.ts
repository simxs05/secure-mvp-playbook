/**
 * Subscription state and access in one place (docs/33-billing-and-subscriptions.md, sections 3 and 4).
 * Webhooks are a doorbell: fetch the current subscription and store that, never the event's copy.
 */
export type SubStatus = "incomplete" | "incomplete_expired" | "trialing" | "active" | "past_due" | "unpaid" | "paused" | "canceled";
export interface ProviderSubscription { id: string; customerId: string; priceId: string; status: SubStatus }
export type Access = "blocked" | "full" | "grace" | "read_only" | "none";
export const GRACE_MS = 7 * 24 * 60 * 60_000;

/** Returns false when a newer fetch already stored its answer. */
export async function syncSubscription(
  db: D1Database, fetchCurrent: (id: string) => Promise<ProviderSubscription>, id: string, clock: () => number = Date.now,
): Promise<boolean> {
  const fetchedAt = clock(); // BEFORE the fetch, so a slow old answer can't overwrite a newer one
  const s = await fetchCurrent(id);
  const res = await db.prepare(
    `INSERT INTO subscriptions (id, provider_customer_id, price_id, status, past_due_since, fetched_at)
     VALUES (?1, ?2, ?3, ?4, CASE WHEN ?4 = 'past_due' THEN ?5 END, ?5)
     ON CONFLICT (id) DO UPDATE SET price_id = excluded.price_id, status = excluded.status,
       past_due_since = CASE WHEN excluded.status = 'past_due' THEN COALESCE(subscriptions.past_due_since, excluded.fetched_at) END,
       fetched_at = excluded.fetched_at
     WHERE subscriptions.fetched_at < excluded.fetched_at`,
  ).bind(s.id, s.customerId, s.priceId, s.status, fetchedAt).run();
  return res.meta.changes === 1;
}

/**
 * The only function that decides access. A hold wins over everything. Two live subscriptions still mean
 * "full": the customer is paying twice, so locking them out would punish them for our bug. Find those with
 * accountsWithDuplicateSubscriptions() and refund one.
 */
export async function accessState(db: D1Database, accountId: string, now = Date.now()): Promise<Access> {
  const row = await db.prepare(
    `SELECT CASE
       WHEN EXISTS (SELECT 1 FROM access_holds WHERE account_id = ?1 AND released_at IS NULL) THEN 'blocked'
       WHEN MAX(s.status IN ('active', 'trialing')) = 1 THEN 'full'
       WHEN MAX(s.status = 'past_due' AND s.past_due_since > ?2) = 1 THEN 'grace'
       WHEN MAX(s.status IN ('past_due', 'unpaid', 'paused')) = 1 THEN 'read_only'
       ELSE 'none' END AS access
     FROM billing_customers c JOIN subscriptions s ON s.provider_customer_id = c.provider_customer_id
     WHERE c.account_id = ?1`,
  ).bind(accountId, now - GRACE_MS).first<{ access: Access }>();
  return row?.access ?? "none";
}

/** For the nightly reconciliation: accounts paying more than once. Anything here needs a person. */
export async function accountsWithDuplicateSubscriptions(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(
    `SELECT c.account_id AS id FROM billing_customers c JOIN subscriptions s ON s.provider_customer_id = c.provider_customer_id
      WHERE s.status IN ('active', 'trialing', 'past_due') GROUP BY c.account_id HAVING COUNT(*) > 1 ORDER BY 1`,
  ).all<{ id: string }>();
  return results.map((r) => r.id);
}
