import { websites } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { shareUnlockInputSchema } from "@/lib/schemas/sharing";
import { verifyPassword } from "../../auth/password";
import { isRateLimited, rateLimitHits } from "../../auth/rate-limit";
import { shareAccessCookie, shareAccessToken } from "../../auth/share";
import { publicProcedure } from "../../orpc";

export const unlock = publicProcedure
  .input(shareUnlockInputSchema)
  .handler(async ({ input, context }) => {
    // Per link as well as per IP, so a botnet can't spread guesses across addresses.
    const linkKey = `share:id:${input.shareId}`;
    const limited =
      (await isRateLimited(context.redis, `share:${context.ip}`, 20, 900)) ||
      (await rateLimitHits(context.redis, linkKey)) >= 100;

    if (limited) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many attempts. Try again later.",
      });
    }

    const website = await context.db.query.websites.findFirst({
      where: eq(websites.publicShareId, input.shareId),
    });

    if (!website?.isActive || !website.publicSharePasswordHash) {
      throw new ORPCError("NOT_FOUND");
    }

    if (
      !(await verifyPassword(website.publicSharePasswordHash, input.password))
    ) {
      // Only wrong guesses count, so a busy link can't lock itself. Never reset on success:
      // anyone with the password could then wipe an attacker's count.
      await isRateLimited(context.redis, linkKey, 100, 900);

      throw new ORPCError("UNAUTHORIZED", { message: "Incorrect password" });
    }

    context.resHeaders.append(
      "set-cookie",
      shareAccessCookie(website, input.embed),
    );

    return { token: input.embed ? shareAccessToken(website) : undefined };
  });
