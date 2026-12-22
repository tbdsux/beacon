import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { callGoogle } from "../../google";
import { authedProcedure } from "../../orpc";

export const sites = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    return callGoogle(context.db, input.websiteId, "search_console", (api) =>
      api.listSearchConsoleSites(),
    );
  });
