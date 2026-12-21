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
  /** The previous webhook secret, set only during a rotation (docs/operations.md). Remove it when done. */
  WEBHOOK_SECRET_PREVIOUS?: string;
  AI_DAILY_CAP_USD?: string;
  /** Master key-encryption key for crypto-shredding: base64 of 32 random bytes. Secret store only. */
  DATA_KEK?: string;
  /** The previous master key, set only while rewrapUserKeys() moves every data key to DATA_KEK. */
  DATA_KEK_PREVIOUS?: string;
  /** A decoy API key planted where only an intruder would find it. Any use of it raises an alert. */
  CANARY_API_KEY?: string;
  /** HMAC key for hashing IP addresses in logs (a plain SHA-256 of an IPv4 address is easy to reverse). */
  IP_HASH_KEY?: string;
  /** Optional incoming-webhook URL for alerts (Slack-compatible). Secret store only: the URL is the credential. */
  ALERT_WEBHOOK_URL?: string;
  /** Optional "whsec_<base64>" key: alerts are then signed like Standard Webhooks, so your receiver can verify them. */
  ALERT_WEBHOOK_SECRET?: string;
  /** 5xx responses in a rolling 5 minutes that raise an "error_spike" alert. Default 20. */
  ERROR_SPIKE_THRESHOLD?: string;
}
