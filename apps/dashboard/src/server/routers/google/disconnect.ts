import { googleConnections } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import { googleServiceInputSchema } from "@/lib/schemas/imports";
import { requireWebsite } from "../../auth/website-access";
import { revokeGoogleTokens } from "../../google";
import { authedProcedure } from "../../orpc";

/** Deletes the token here and revokes it at Google; `revoked` is false when Google did not answer. */
export const disconnect = authedProcedure
  .input(googleServiceInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const deleted = await context.db
      .delete(googleConnections)
      .where(
        and(
          eq(googleConnections.websiteId, input.websiteId),
          eq(googleConnections.service, input.service),
        ),
      )
      .returning();

    return { revoked: await revokeGoogleTokens(deleted) };
  });
