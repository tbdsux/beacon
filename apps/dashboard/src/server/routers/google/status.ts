import { googleConnections } from "@beacon/db-postgres";
import type { GoogleService } from "@beacon/shared";
import { eq } from "drizzle-orm";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { loadGoogleApp } from "../../google";
import { authedProcedure } from "../../orpc";

export type ConnectionState = "none" | "connected" | "reconnect";

export const status = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    const [app, connections] = await Promise.all([
      loadGoogleApp(context.db),
      context.db
        .select({
          service: googleConnections.service,
          needsReconnect: googleConnections.needsReconnect,
        })
        .from(googleConnections)
        .where(eq(googleConnections.websiteId, input.websiteId)),
    ]);
    const stateOf = (service: GoogleService): ConnectionState => {
      const connection = connections.find((c) => c.service === service);

      if (!connection) {
        return "none";
      }

      return connection.needsReconnect ? "reconnect" : "connected";
    };

    return {
      /** A superadmin has saved an OAuth client. */
      configured: app !== null,
      analytics: stateOf("analytics"),
      searchConsole: stateOf("search_console"),
    };
  });
