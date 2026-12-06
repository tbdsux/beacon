import { forwardedFor, proxyBeacon } from "@tbdhdev/beacon-sdk/server";

// The browser posts events here, on the site's own origin; this forwards them to ingest.
export function POST(request: Request) {
  return proxyBeacon(request, {
    endpoint: "http://localhost:8080/x/e",
    apiKey: process.env.BEACON_API_KEY ?? "",
    // Next fills x-forwarded-for from the socket only when the client sent none: fine in development.
    // In production, use a proxy that sets it or your host's header (see the SDK README).
    clientIp: forwardedFor(request),
  });
}
