import { createFileRoute } from "@tanstack/react-router";
import { sql } from "drizzle-orm";
import { getServices } from "@/server/services";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          await getServices().db.execute(sql`SELECT 1`);
        } catch (error) {
          console.error(error);

          return Response.json({ ok: false }, { status: 503 });
        }

        return Response.json({ ok: true });
      },
    },
  },
});
