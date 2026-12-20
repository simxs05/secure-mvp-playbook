import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";
import { randomBytes } from "node:crypto";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  // A fresh random webhook secret for every test run: no secret, real or fake, is ever committed.
  const webhookSecret = "whsec_" + randomBytes(24).toString("base64");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, WEBHOOK_SECRET: webhookSecret } },
      }),
    ],
    test: { setupFiles: ["./test/apply-migrations.ts"] },
  };
});
