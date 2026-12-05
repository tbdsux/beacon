import { proxyBeacon } from "@beacon/sdk/server";

// The browser posts events here, on the site's own origin; this forwards them to ingest.
export function POST(request: Request) {
  return proxyBeacon(request, {
    endpoint: "http://localhost:8080/x/e",
    apiKey: process.env.BEACON_API_KEY ?? "",
  });
}
