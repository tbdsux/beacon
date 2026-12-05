import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  test: {
    env: {
      POSTGRES_URL: "postgres://test",
      CLICKHOUSE_URL: "http://localhost:8123",
      REDIS_URL: "redis://localhost",
      AUTH_SECRET: "test-auth-secret-0123456789",
    },
  },
});
