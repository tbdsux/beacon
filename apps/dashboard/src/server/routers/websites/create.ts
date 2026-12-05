import { websites } from "@beacon/db-postgres";
import { websiteInputSchema } from "@/lib/schemas/websites";
import { adminProcedure } from "../../orpc";

export const create = adminProcedure
  .input(websiteInputSchema)
  .handler(async ({ input, context }) => {
    const [website] = await context.db
      .insert(websites)
      .values({ ...input, ownerId: context.user.id })
      .returning({ id: websites.id });

    return website!;
  });
