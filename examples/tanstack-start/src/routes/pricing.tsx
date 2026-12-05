import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/pricing")({
  validateSearch: (search: Record<string, unknown>): { plan?: string } =>
    typeof search.plan === "string" ? { plan: search.plan } : {},
  head: () => ({ meta: [{ title: "Pricing · Beacon × TanStack Start" }] }),
  component: () => (
    <main>
      <h1>Pricing</h1>
      <p>Free while you test.</p>
    </main>
  ),
});
