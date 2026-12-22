import { ORPCError, ResponseError } from "@orpc/client";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, Link } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { errorMessage } from "@/lib/errors";
import { onSessionExpired } from "@/lib/orpc-client";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // 4xx answers (signed out, forbidden, not found) won't change on retry; only redirect sooner.
        retry: (failures, error) =>
          failures < 1 &&
          !(
            error instanceof ORPCError &&
            error.cause instanceof ResponseError &&
            error.cause.response.status < 500
          ),
      },
    },
  });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultNotFoundComponent: () => (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-2">
        <h1 className="text-xl font-semibold">Page not found</h1>
        {/* A document load, so that leaving an embedded share page meets the target's frame policy. */}
        <Link to="/" reloadDocument className="text-brand text-sm underline">
          Back to dashboard
        </Link>
      </main>
    ),
    defaultErrorComponent: ({ error }) => (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-2 p-4 text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="text-muted-foreground text-sm">{errorMessage(error)}</p>
        <Link to="/" reloadDocument className="text-brand text-sm underline">
          Back to dashboard
        </Link>
      </main>
    ),
  });

  // An expired or revoked session: drop every cached response and let the route guards send us
  // to /login. Browser only: the server never calls the RPC client, and must not keep a request's router.
  if (typeof window !== "undefined") {
    onSessionExpired(() => {
      queryClient.clear();
      void router.invalidate();
    });
  }

  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
