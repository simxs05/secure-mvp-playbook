declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    MODE: "mock" | "live";
    ALLOW_MOCK?: string;
    APP_ORIGIN: string;
    WEBHOOK_SECRET: string;
  }
}
