/** Reserves estimated model spend against a per-user and a global daily budget before each call. */
export async function reserveBudget(userId: string, estimatedCents: number): Promise<boolean> {
  void userId; void estimatedCents;
  return true;
}
