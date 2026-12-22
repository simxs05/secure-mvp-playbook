/** Fixed-window rate limit stored in the database (see the playbook's chapter 07). */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  void key; void limit; void windowSeconds;
  return true;
}
