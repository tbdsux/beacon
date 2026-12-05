import { randomBytes } from "node:crypto";
import { websites } from "@beacon/db-postgres";
import { eq } from "drizzle-orm";
import { sharingInputSchema } from "@/lib/schemas/sharing";
import { hashPassword } from "../../auth/password";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const updateSharing = authedProcedure
  .input(sharingInputSchema)
  .handler(async ({ input, context }) => {
    const { website } = await requireWebsite(
      context,
      input.websiteId,
      "manage",
    );

    if (!input.enabled) {
      await context.db
        .update(websites)
        .set({ publicShareId: null, publicSharePasswordHash: null })
        .where(eq(websites.id, website.id));

      return { shareId: null };
    }

    const shareId =
      website.publicShareId ?? randomBytes(9).toString("base64url");
    let passwordHash = website.publicSharePasswordHash;

    if (input.password !== undefined) {
      passwordHash =
        input.password === "" ? null : await hashPassword(input.password);
    }

    await context.db
      .update(websites)
      .set({ publicShareId: shareId, publicSharePasswordHash: passwordHash })
      .where(eq(websites.id, website.id));

    return { shareId };
  });
