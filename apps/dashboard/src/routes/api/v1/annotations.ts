import { annotations } from "@beacon/db-postgres";
import { createFileRoute } from "@tanstack/react-router";
import { annotationInputSchema } from "@/lib/schemas/annotations";
import { apiError, authenticateApiKey } from "@/server/auth/api-key";
import { getServices } from "@/server/services";

/** CI/CD deploy markers: POST JSON with `Authorization: Bearer bcn_…` (scope write:annotations). */
export const Route = createFileRoute("/api/v1/annotations")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Parsed before the key is checked (the body names the website), so cap it first.
        if (Number(request.headers.get("content-length")) > 16_384) {
          return Response.json({ error: "Body too large" }, { status: 413 });
        }

        const parsed = annotationInputSchema.safeParse(
          await request.json().catch(() => null),
        );

        if (!parsed.success) {
          return Response.json(
            { error: "Invalid body", issues: parsed.error.issues },
            { status: 400 },
          );
        }

        try {
          const key = await authenticateApiKey(
            request,
            "write:annotations",
            parsed.data.websiteId,
          );
          const [row] = await getServices()
            .db.insert(annotations)
            .values({
              ...parsed.data,
              occurredAt: parsed.data.occurredAt
                ? new Date(parsed.data.occurredAt)
                : new Date(),
              createdBy: key.userId,
            })
            .returning();

          return Response.json(row, { status: 201 });
        } catch (error) {
          return apiError(error);
        }
      },
    },
  },
});
