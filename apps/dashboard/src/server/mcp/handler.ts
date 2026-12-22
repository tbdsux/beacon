import {
  createMcpHandler,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import {
  ApiAuthError,
  authenticateApiKeyScope,
  isKeyRateLimited,
  type ApiKey,
} from "../auth/api-key";
import { relyingParty } from "../auth/passkey";
import { getServices } from "../services";
import { createServer } from "./server";
import { ToolError } from "./tool";

const RATE_LIMITED =
  "This API key made too many requests. Wait a minute, then try again.";

function errorResponse(
  status: number,
  message: string,
  headers?: Record<string, string>,
) {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32_000, message }, id: null },
    { status, headers },
  );
}

function authErrorResponse(error: unknown): Response {
  if (!(error instanceof ApiAuthError)) {
    console.error(error);

    return errorResponse(500, "Internal server error");
  }

  switch (error.status) {
    case 429:
      return errorResponse(429, RATE_LIMITED, { "Retry-After": "60" });
    case 403:
      return errorResponse(403, error.message, {
        "WWW-Authenticate":
          'Bearer error="insufficient_scope", scope="read:stats"',
      });
    default:
      return errorResponse(
        401,
        `${error.message}. Send a Beacon API key with the read:stats scope as "Authorization: Bearer bcn_…".`,
        { "WWW-Authenticate": 'Bearer scope="read:stats"' },
      );
  }
}

/** Model Context Protocol over Streamable HTTP, stateless, for API keys with read:stats. */
export async function handleMcpRequest(request: Request): Promise<Response> {
  // Only browsers send Origin. The spec has servers check it against DNS rebinding.
  const badOrigin =
    request.headers.has("origin") &&
    originValidationResponse(request, [relyingParty().rpId]);

  if (badOrigin) {
    return badOrigin;
  }

  if (request.method !== "POST") {
    return errorResponse(405, "Method not allowed. Use POST.", {
      Allow: "POST",
    });
  }

  let key: ApiKey;

  try {
    key = await authenticateApiKeyScope(request, "read:stats");
  } catch (error) {
    return authErrorResponse(error);
  }

  let calls = 0;
  const { db, clickhouse } = getServices();
  const handler = createMcpHandler(
    () =>
      createServer({
        db,
        clickhouse,
        key,
        // The request was counted with its key. Older clients can batch many calls in one
        // request, so count each one after the first too.
        countCall: async () => {
          calls += 1;

          if (calls > 1 && (await isKeyRateLimited(key))) {
            throw new ToolError(RATE_LIMITED);
          }
        },
      }),
    {
      // Same cap as Nginx, for requests that reach the container directly.
      maxRequestBodySize: 1024 * 1024,
      // Nothing here sends change notifications, so refuse streams that would wait for them.
      maxSubscriptions: 0,
    },
  );

  const response = await handler.fetch(request);

  // The rest of the body stays unread, so the next request on this connection would hang.
  if (response.status === 413) {
    response.headers.set("Connection", "close");
  }

  return response;
}
