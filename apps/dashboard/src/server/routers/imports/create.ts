import { webhookUrlIssue } from "@beacon/shared";
import { encryptSecret, importTestServer } from "@beacon/shared/server";
import { ORPCError } from "@orpc/server";
import { importInputSchema } from "@/lib/schemas/imports";
import { isRateLimited } from "../../auth/rate-limit";
import { requireWebsite } from "../../auth/website-access";
import { env } from "../../env";
import { callGoogle } from "../../google";
import { IMPORTS_PER_HOUR, startImport } from "../../imports";
import { authedProcedure } from "../../orpc";

/** Starts a GA4 or Umami import. Plausible exports come in through /api/imports/plausible. */
export const create = authedProcedure
  .input(importInputSchema)
  .handler(async ({ input, context }) => {
    const { websiteId } = input;

    await requireWebsite(context, websiteId, "manage");

    if (
      await isRateLimited(
        context.redis,
        `import:${context.user.id}`,
        IMPORTS_PER_HOUR,
        3600,
      )
    ) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many imports. Try again later.",
      });
    }

    const createdBy = context.user.id;

    if (input.source === "ga4") {
      const { propertyId } = input;
      const property = await callGoogle(
        context.db,
        websiteId,
        "analytics",
        (api) => api.getGa4Property(propertyId),
      );

      return startImport(context, {
        websiteId,
        source: "ga4",
        label: property.displayName || propertyId,
        config: { propertyId },
        createdBy,
      });
    }

    const { origin, host } = new URL(input.url);
    const issue =
      origin === importTestServer()
        ? null
        : webhookUrlIssue(input.url, "Umami");

    if (issue) {
      throw new ORPCError("BAD_REQUEST", { message: issue });
    }

    return startImport(context, {
      websiteId,
      source: "umami",
      label: host,
      config: { umamiUrl: input.url, umamiWebsiteId: input.umamiWebsiteId },
      secretEncrypted: encryptSecret(input.apiKey, env().AUTH_SECRET),
      createdBy,
    });
  });
