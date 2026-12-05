import { websites } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { hasShareAccess, shareAccessCookie } from "../../auth/share";
import { publicProcedure } from "../../orpc";

/** Opening an open share link grants its access cookie; a protected one stays locked until unlock. */
export const get = publicProcedure
  .input(z.object({ shareId: z.string().min(1).max(64) }))
  .handler(async ({ input, context }) => {
    const website = await context.db.query.websites.findFirst({
      where: eq(websites.publicShareId, input.shareId),
    });

    if (!website?.isActive) {
      throw new ORPCError("NOT_FOUND", {
        message: "This shared dashboard does not exist",
      });
    }

    if (!website.publicSharePasswordHash) {
      context.resHeaders.append("set-cookie", shareAccessCookie(website));
    } else if (!hasShareAccess(context.request, website)) {
      return { locked: true as const, name: website.name };
    }

    return {
      locked: false as const,
      name: website.name,
      websiteId: website.id,
      domain: website.domain,
      timezone: website.timezone,
      trackWebVitals: website.trackWebVitals,
    };
  });
