import { defineConfig } from "@docpine/kit";

export default defineConfig({
  title: "Beacon",
  description: "Self-hosted, privacy-friendly web analytics.",
  theme: "./theme.css",
  components: { Logo: "./components/logo.tsx" },
  repo: "https://github.com/tbdsux/beacon",
  editUrl: "https://github.com/tbdsux/beacon/edit/main/apps/docs/{path}",
});
