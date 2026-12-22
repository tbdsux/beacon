import { websites } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { shareGetInputSchema } from "@/lib/schemas/sharing";
import {
  hasShareAccess,
  shareAccessCookie,
  shareAccessToken,
} from "../../auth/share";
import { publicProcedure } from "../../orpc";

/**
 * Opening an open share link grants access: as a cookie, or as a token for an embed, so visitors of
 * the page around it get no cookie. A protected link stays locked until unlock.
 */
export const get = publicProcedure
  .input(shareGetInputSchema)
  .handler(async ({ input, context }) => {
    const website = await context.db.query.websites.findFirst({
      where: eq(websites.publicShareId, input.shareId),
    });

    if (!website?.isActive) {
      throw new ORPCError("NOT_FOUND", {
        message: "This shared dashboard does not exist",
      });
    }

    const open = !website.publicSharePasswordHash;

    if (!open && !hasShareAccess(context.request, website)) {
      return { locked: true as const, name: website.name };
    }

    if (open && !input.embed) {
      context.resHeaders.append("set-cookie", shareAccessCookie(website));
    }

    return {
      locked: false as const,
      name: website.name,
      websiteId: website.id,
      domain: website.domain,
      timezone: website.timezone,
      trackWebVitals: website.trackWebVitals,
      // A protected link hands out its token in `share.unlock` only.
      token: open && input.embed ? shareAccessToken(website) : undefined,
    };
  });
