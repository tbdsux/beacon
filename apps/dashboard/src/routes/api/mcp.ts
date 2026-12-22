import { createFileRoute } from "@tanstack/react-router";
import { handleMcpRequest } from "@/server/mcp/handler";

/** The MCP endpoint for AI agents: `Authorization: Bearer bcn_…` (scope read:stats). */
export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: { ANY: ({ request }) => handleMcpRequest(request) },
  },
});
