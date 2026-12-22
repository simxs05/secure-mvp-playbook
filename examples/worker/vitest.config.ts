import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";
import { randomBytes } from "node:crypto";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  // Fresh random secrets for every test run: no secret, real or fake, is ever committed.
  const webhookSecret = "whsec_" + randomBytes(24).toString("base64");
  const dataKek = randomBytes(32).toString("base64");
  const canaryKey = "ck_" + randomBytes(24).toString("hex");
  const ipHashKey = randomBytes(32).toString("base64");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // Local-only values (wrangler.toml ships fail-closed production defaults; see .dev.vars.example).
            MODE: "mock",
            ALLOW_MOCK: "true",
            APP_ORIGIN: "http://localhost:8787",
            WEBHOOK_SECRET: webhookSecret,
            DATA_KEK: dataKek,
            CANARY_API_KEY: canaryKey,
            IP_HASH_KEY: ipHashKey,
          },
        },
      }),
    ],
    test: { setupFiles: ["./test/apply-migrations.ts"] },
  };
});
