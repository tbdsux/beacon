import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    starlight({
      title: "Beacon",
      description: "Self-hosted, privacy-friendly web analytics.",
      logo: { src: "./src/assets/logo.svg" },
      // Geist is the dashboard's typeface, so the docs read like the product.
      customCss: [
        "@fontsource-variable/geist",
        "@fontsource-variable/geist-mono",
        "./src/styles/custom.css",
      ],
      components: { Hero: "./src/components/hero.astro" },
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/tbdsux/beacon",
        },
      ],
      editLink: {
        baseUrl: "https://github.com/tbdsux/beacon/edit/main/apps/docs/",
      },
      sidebar: [
        {
          label: "Getting started",
          items: [
            "getting-started/introduction",
            "getting-started/self-hosting",
            "getting-started/first-run",
          ],
        },
        {
          label: "Tracking",
          items: [
            "tracking/script",
            "tracking/sdk",
            "tracking/frameworks",
            "tracking/server",
            "tracking/privacy",
          ],
        },
        {
          label: "Dashboard",
          items: [
            "dashboard/overview",
            "dashboard/events",
            "dashboard/goals",
            "dashboard/revenue",
            "dashboard/funnels",
            "dashboard/live",
            "dashboard/web-vitals",
            "dashboard/errors",
            "dashboard/website-settings",
            "dashboard/sharing",
            "dashboard/exports",
            "dashboard/alerts",
            "dashboard/imports",
            "dashboard/search-console",
            "dashboard/journeys",
            "dashboard/retention",
          ],
        },
        {
          label: "Administration",
          items: [
            "admin/users",
            "admin/api-keys",
            "admin/profile",
            "admin/instance-settings",
            "admin/system",
          ],
        },
        {
          label: "Reference",
          items: [
            "reference/http-api",
            "reference/environment",
            "reference/mcp",
          ],
        },
      ],
    }),
  ],
});
