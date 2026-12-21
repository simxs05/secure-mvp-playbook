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
  }
}
