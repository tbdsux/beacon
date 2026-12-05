import { systemSettings } from "@beacon/db-postgres";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { env } from "../../env";
import { authedProcedure } from "../../orpc";

export const get = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    const { website, canManage } = await requireWebsite(
      context,
      input.websiteId,
      "view",
    );
    const [settings] = await context.db.select().from(systemSettings);
    const { publicSharePasswordHash, members: _members, ...rest } = website;

    return {
      ...rest,
      hasSharePassword: publicSharePasswordHash !== null,
      canManage,
      tracker: {
        prefix: env().INGEST_PREFIX.replace(/\/$/, ""),
        scriptName: settings?.trackerScriptName ?? "s.js",
        eventPath: settings?.ingestEventPath ?? "e",
      },
    };
  });
