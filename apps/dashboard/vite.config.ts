import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// Local dev reads the repo-root .env; containers get real environment variables.
try {
  process.loadEnvFile(resolve(import.meta.dirname, "../../.env"));
} catch {
  // No .env file.
}

export default defineConfig({
  server: { port: 3000 },
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  ssr: { external: ["@node-rs/argon2"] },
  plugins: [tailwindcss(), tanstackStart(), nitro(), viteReact()],
});
