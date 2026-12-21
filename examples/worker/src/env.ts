export interface Env {
  DB: D1Database;
  /** "mock" (default: nothing is sent, bot check accepts "mock-pass") or "live". */
  MODE: "mock" | "live";
  /** Must be "true" for mock mode to run at all. Never set it in production. */
  ALLOW_MOCK?: string;
  APP_ORIGIN: string;
  TURNSTILE_SECRET?: string;
  EMAIL_SEND_KEY?: string;
  EMAIL_FROM?: string;
  WEBHOOK_SECRET: string;
  AI_DAILY_CAP_USD?: string;
  /** Master key-encryption key for crypto-shredding: base64 of 32 random bytes. Secret store only. */
  DATA_KEK?: string;
  /** A decoy API key planted where only an intruder would find it. Any use of it raises an alert. */
  CANARY_API_KEY?: string;
  /** HMAC key for hashing IP addresses in logs (a plain SHA-256 of an IPv4 address is easy to reverse). */
  IP_HASH_KEY?: string;
}
