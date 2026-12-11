import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./tests/test-env.ts";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    // All suites share one Postgres database, so files run one at a time.
    fileParallelism: false,
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      PAYME_MERCHANT_ID: "test-merchant-id",
      PAYME_KEY: "test-merchant-key",
      PAYME_CHECKOUT_URL: "https://test.paycom.uz",
      APP_URL: "http://localhost:3000",
    },
  },
});
