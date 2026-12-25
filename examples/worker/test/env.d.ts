declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    MODE: "mock" | "live";
    ALLOW_MOCK?: string;
    APP_ORIGIN: string;
    WEBHOOK_SECRET: string;
    DATA_KEK?: string;
    CANARY_API_KEY?: string;
    IP_HASH_KEY?: string;
    WEBHOOK_SECRET_PREVIOUS?: string;
    DATA_KEK_PREVIOUS?: string;
    ALERT_WEBHOOK_URL?: string;
    ALERT_WEBHOOK_SECRET?: string;
    ERROR_SPIKE_THRESHOLD?: string;
  }
}

declare module "*?raw" {
  const text: string;
  export default text;
}
