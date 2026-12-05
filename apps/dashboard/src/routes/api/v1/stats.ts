import { getOverview } from "@beacon/db-clickhouse";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { boundedRange } from "@/lib/schemas/analytics";
import { apiError, authenticateApiKey } from "@/server/auth/api-key";
import { getServices } from "@/server/services";

const querySchema = boundedRange(
  z
    .object({
      websiteId: z.uuid(),
      from: z.iso.datetime().optional(),
      to: z.iso.datetime().optional(),
    })
    .transform(({ websiteId, from, to = new Date().toISOString() }) => ({
      websiteId,
      to,
      from: from ?? new Date(Date.parse(to) - 30 * 86_400_000).toISOString(),
    })),
);

/** GET ?websiteId=…[&from=ISO&to=ISO] (default: last 30 days), scope read:stats. */
export const Route = createFileRoute("/api/v1/stats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const parsed = querySchema.safeParse(
          Object.fromEntries(new URL(request.url).searchParams),
        );

        if (!parsed.success) {
          return Response.json(
            { error: "Invalid query", issues: parsed.error.issues },
            { status: 400 },
          );
        }

        try {
          await authenticateApiKey(
            request,
            "read:stats",
            parsed.data.websiteId,
          );

          const to = new Date(parsed.data.to);
          const from = new Date(parsed.data.from);
          const stats = await getOverview(getServices().clickhouse, {
            websiteId: parsed.data.websiteId,
            from,
            to,
          });

          return Response.json({
            websiteId: parsed.data.websiteId,
            from: from.toISOString(),
            to: to.toISOString(),
            ...stats,
          });
        } catch (error) {
          return apiError(error);
        }
      },
    },
  },
});
