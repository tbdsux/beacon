import { proxyBeacon } from "@beacon/sdk/server";
import { createFileRoute } from "@tanstack/react-router";

// The browser posts events here, on the site's own origin; this forwards them to ingest.
export const Route = createFileRoute("/api/e")({
  server: {
    handlers: {
      POST: ({ request }) =>
        proxyBeacon(request, {
          endpoint: "http://localhost:8080/x/e",
          apiKey: process.env.BEACON_API_KEY ?? "",
        }),
    },
  },
});
