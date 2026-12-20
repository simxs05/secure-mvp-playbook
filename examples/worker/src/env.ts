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
}
