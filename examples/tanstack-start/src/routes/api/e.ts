import { createFileRoute } from "@tanstack/react-router";
import { getRequestIP } from "@tanstack/react-start/server";
import { proxyBeacon } from "@tbdhdev/beacon-sdk/server";

// The browser posts events here, on the site's own origin; this forwards them to ingest.
export const Route = createFileRoute("/api/e")({
  server: {
    handlers: {
      POST: ({ request }) =>
        proxyBeacon(request, {
          endpoint: "http://localhost:8080/x/e",
          apiKey: process.env.BEACON_API_KEY ?? "",
          // Nothing in front in development: the socket's address is the visitor's.
          clientIp: getRequestIP(),
        }),
    },
  },
});
