import { defineConfig } from "@playwright/test";

const PORT = 3417;

// Runs against the production build (`next build` first): dev mode needs 'unsafe-eval' and hides CSP bugs.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // a flaky security test is a bug, not something to retry until it is green
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    // Test-only value, long enough for lib/cron-auth.ts to accept it.
    env: { CRON_SECRET: "e2e-only-".padEnd(40, "x"), DB_HOST: "db.example.com", NEXT_TELEMETRY_DISABLED: "1" },
  },
});
