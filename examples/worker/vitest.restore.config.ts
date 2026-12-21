import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

/**
 * Restore drill (scripts/restore-drill.sh sets the two paths). Loads a `wrangler d1 export` dump into a
 * fresh, throwaway D1 database inside the Workers runtime and runs scripts/restore-drill.check.ts against it.
 * Not part of `npm test`: it only runs when a dump is given.
 */
export default defineConfig(async () => {
  const dumpPath = process.env.RESTORE_SQL_FILE;
  const countsPath = process.env.EXPECTED_COUNTS_FILE;
  if (!dumpPath || !countsPath) throw new Error("Run this through scripts/restore-drill.sh");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: await readD1Migrations("./migrations"),
            RESTORE_SQL: readFileSync(dumpPath, "utf8"),
            EXPECTED_COUNTS: readFileSync(countsPath, "utf8"),
            WEBHOOK_SECRET: "whsec_" + randomBytes(24).toString("base64"),
            IP_HASH_KEY: randomBytes(32).toString("base64"),
          },
        },
      }),
    ],
    test: { include: ["scripts/restore-drill.check.ts"] },
  };
});
