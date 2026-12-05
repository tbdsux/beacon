import { fileURLToPath } from "node:url";
import { migratePostgres } from "./migrate";

const url = process.env.POSTGRES_URL;

if (!url) {
  throw new Error("POSTGRES_URL is required");
}

await migratePostgres(
  url,
  fileURLToPath(new URL("../migrations", import.meta.url)),
);
console.log("postgres migrations applied");
