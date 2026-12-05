import { websites } from "@beacon/db-postgres";
import { eq } from "drizzle-orm";
import { websiteUpdateInputSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const update = authedProcedure
  .input(websiteUpdateInputSchema)
  .handler(async ({ input, context }) => {
    const { id, ...values } = input;

    await requireWebsite(context, id, "manage");
    await context.db.update(websites).set(values).where(eq(websites.id, id));

    return { ok: true };
  });
