import { COMMON_ERROR_STATUSES, ORPCError, onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { RequestLimitHandlerPlugin } from "@orpc/server/plugins";
import { createFileRoute } from "@tanstack/react-router";
import { isSameOrigin } from "@/server/request";
import { appRouter } from "@/server/routers/_app";

// Same table the handler answers with; unknown codes answer 400.
const errorStatuses: Record<string, number> = COMMON_ERROR_STATUSES;

const handler = new RPCHandler(appRouter, {
  // Same cap as Nginx, for requests that reach the container directly.
  plugins: [new RequestLimitHandlerPlugin({ maxBodySize: 1024 * 1024 })],
  interceptors: [
    onError((error) => {
      if (
        !(error instanceof ORPCError) ||
        (errorStatuses[error.code as string] ?? 400) >= 500
      ) {
        console.error(error);
      }
    }),
  ],
});

async function handle({ request }: { request: Request }) {
  if (request.method !== "GET" && !isSameOrigin(request)) {
    return new Response("Cross-origin request blocked", { status: 403 });
  }

  const resHeaders = new Headers();
  const { matched, response } = await handler.handle(request, {
    prefix: "/api/rpc",
    context: { request, resHeaders },
  });

  if (!matched) {
    return new Response("Not Found", { status: 404 });
  }

  resHeaders.forEach((value, key) => response.headers.append(key, value));

  return response;
}

export const Route = createFileRoute("/api/rpc/$")({
  server: { handlers: { GET: handle, POST: handle } },
});
