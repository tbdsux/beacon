import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  schemaFilter: ["app"],
  casing: "snake_case",
  dbCredentials: {
    url:
      process.env.POSTGRES_URL ??
      "postgres://beacon:beacon@localhost:5432/beacon",
  },
});
