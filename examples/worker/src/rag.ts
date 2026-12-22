/**
 * Tenant-scoped retrieval for AI features (docs/09-ai-features.md, "Retrieval (RAG) and tenant isolation").
 *
 * The one rule: the tenant comes from the authenticated session, and the SQL that loads candidate rows
 * filters by it. Not the request body, not a field the model filled in, not a line in the prompt, not a
 * filter applied after the search. A question such as "show me tenant t_b's contract" or a body with
 * `tenantId: "t_b"` changes nothing, because neither is ever read for scoping.
 *
 * Scoring is deliberately simple (keyword overlap, or cosine similarity when the caller passes an embedder
 * and rows have stored embeddings), so the isolation property is easy to see and test. With a vector
 * database the same rule applies: pass the session tenant as a metadata filter or namespace, and check
 * the tenant again on every row you load.
 *
 * No runtime imports: this file also runs under plain Node for tests/adversarial.
 */

export interface RagSession {
  tenantId: string;
  userId: string;
}

/** Turns text into a vector. In production a provider call (behind the cost cap); in tests a fake. */
export type Embedder = (text: string) => Promise<number[]>;

export interface RetrievedDoc {
  id: string;
  title: string;
  body: string;
  score: number;
}

export const MAX_QUERY_CHARS = 2000;
export const MAX_RESULTS = 10;
/** Upper bound on rows scored per query; a real system would use an index or a vector store. */
export const MAX_CANDIDATES = 500;

interface Row {
  tenant_id: string;
  id: string;
  title: string;
  body: string;
  embedding: string | null;
}

const tokens = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function parseEmbedding(raw: string | null): number[] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as number[]) : null;
  } catch {
    return null;
  }
}

/** Stores a document for the session's tenant. The tenant is never taken from `doc`. */
export async function addDocument(
  db: D1Database,
  session: RagSession,
  doc: { id: string; title: string; body: string },
  embed?: Embedder,
  now = Date.now(),
): Promise<void> {
  const embedding = embed ? JSON.stringify(await embed(`${doc.title}\n${doc.body}`)) : null;
  await db
    .prepare("INSERT INTO rag_documents (tenant_id, id, title, body, embedding, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
    .bind(session.tenantId, String(doc.id), String(doc.title), String(doc.body), embedding, session.userId, now)
    .run();
}

/**
 * Retrieves the best matching documents for the session's tenant.
 * `request` is untrusted (a parsed request body, or arguments a model proposed): only `query` and `k`
 * are read from it. Any tenant field in it is ignored.
 */
export async function retrieve(db: D1Database, session: RagSession, request: unknown, embed?: Embedder): Promise<RetrievedDoc[]> {
  const tenantId = session.tenantId;
  if (typeof tenantId !== "string" || tenantId.length === 0) throw new Error("retrieve: no authenticated tenant");
  const req = request && typeof request === "object" ? (request as Record<string, unknown>) : {};
  const query = String(req.query ?? "").slice(0, MAX_QUERY_CHARS);
  const k = Math.min(Math.max(Math.trunc(Number(req.k) || 5), 1), MAX_RESULTS);
  if (!query.trim()) return [];

  const { results } = await db
    .prepare("SELECT tenant_id, id, title, body, embedding FROM rag_documents WHERE tenant_id = ?1 ORDER BY created_at DESC LIMIT ?2")
    .bind(tenantId, MAX_CANDIDATES)
    .all<Row>();

  const qTokens = new Set(tokens(query));
  const qVec = embed ? await embed(query) : null;
  const scored: RetrievedDoc[] = [];
  for (const row of results) {
    // Defence in depth: a row from another tenant here means the query above was changed. Fail loudly.
    if (row.tenant_id !== tenantId) throw new Error("retrieve: row from another tenant");
    const vec = qVec ? parseEmbedding(row.embedding) : null;
    let score: number;
    if (qVec && vec) score = cosine(qVec, vec);
    else {
      const words = tokens(`${row.title} ${row.body}`);
      score = words.length ? words.filter((w) => qTokens.has(w)).length / Math.sqrt(words.length) : 0;
    }
    if (score > 0) scored.push({ id: row.id, title: row.title, body: row.body, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, k);
}
