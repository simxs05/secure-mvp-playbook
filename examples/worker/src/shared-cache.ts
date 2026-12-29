/**
 * Per-tenant shared cache with a single rebuild (docs/30, "Redis, when the table above says so").
 * Works with any store that has these four operations; the chapter shows the Upstash adapter.
 */
export interface CacheStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttlMs: number): Promise<unknown>;
  /** SET key token NX PX ttl. True when this caller got the lock. */
  lock(key: string, token: string, ttlMs: number): Promise<boolean>;
  /** Deletes the lock only if it still holds this token (atomic compare-and-delete). */
  unlock(key: string, token: string): Promise<unknown>;
}

/** Somebody else is still rebuilding and there is nothing stale to serve. Answer 503 with Retry-After. */
export class CacheBusy extends Error {}

interface Entry { tenant: string; value: unknown; freshUntil: number }
export interface CacheOptions {
  ttlMs: number;
  /** How long an expired value may still be served while one request rebuilds it. */
  staleMs: number;
  /** Must be longer than the slowest load: set the database statement timeout below it. */
  maxLoadMs: number;
  pollMs?: number;
}

/** `tenant` comes from the verified session. If the result depends on role or user, put that in `name`. */
export async function cached<T>(store: CacheStore, tenant: string, name: string, o: CacheOptions, load: () => Promise<T>): Promise<T> {
  if (!tenant) throw new Error("cache: tenant is required");
  // Encoded, so tenant "a:b" + name "c" can't collide with tenant "a" + name "b:c".
  const key = `v1:${encodeURIComponent(tenant)}:${encodeURIComponent(name)}`;
  const token = crypto.randomUUID();
  const giveUpAt = Date.now() + o.maxLoadMs;
  try {
    for (;;) {
      const e = (await store.get(key)) as Entry | null | undefined;
      const hit = e && e.tenant === tenant ? e : null;
      if (hit && hit.freshUntil > Date.now()) return hit.value as T;
      const mine = await store.lock(`${key}:lock`, token, o.maxLoadMs);
      if (mine) {
        // Look again: the previous holder may have finished between our read and our lock.
        const again = (await store.get(key)) as Entry | null | undefined;
        if (!again || again.tenant !== tenant || again.freshUntil <= Date.now()) break;
        await store.unlock(`${key}:lock`, token);
        return again.value as T;
      }
      if (hit) return hit.value as T; // stale, and one request is already refreshing it
      if (Date.now() >= giveUpAt) throw new CacheBusy("rebuild still running");
      await new Promise((r) => setTimeout(r, o.pollMs ?? 100));
    }
  } catch (e) {
    if (e instanceof CacheBusy) throw e;
    // The store is down: keep the app up without it. Load-test this case, every request now hits the database.
    console.error("cache unavailable", e instanceof Error ? e.name : "error");
    return load();
  }
  try {
    const value = await load();
    // security-guard: allow insecure-random -- only spreads expiry times; the lock token uses crypto.randomUUID()
    const ttl = o.ttlMs * (0.9 + Math.random() * 0.2); // spread expiry, so keys don't all expire together
    await store.set(key, { tenant, value, freshUntil: Date.now() + ttl } satisfies Entry, Math.ceil(ttl + o.staleMs))
      .catch((e) => console.error("cache write failed", e instanceof Error ? e.name : "error"));
    return value;
  } finally {
    await store.unlock(`${key}:lock`, token).catch(() => {}); // it expires by itself anyway
  }
}
