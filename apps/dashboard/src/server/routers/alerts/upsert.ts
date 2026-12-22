import { alertRules, goals } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { alertInputSchema } from "@/lib/schemas/alerts";
import { requireWebsite } from "../../auth/website-access";
import { EMAIL_DISABLED_MESSAGE, emailEnabled } from "../../email";
import { authedProcedure } from "../../orpc";

export const upsert = authedProcedure
  .input(alertInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    if (input.channel === "email" && !(await emailEnabled(context.db))) {
      throw new ORPCError("BAD_REQUEST", { message: EMAIL_DISABLED_MESSAGE });
    }

    const { id, ...values } = input;

    if (values.goalId) {
      const goal = await context.db.query.goals.findFirst({
        where: and(
          eq(goals.id, values.goalId),
          eq(goals.websiteId, values.websiteId),
        ),
      });

      if (!goal) {
        throw new ORPCError("BAD_REQUEST", {
          message: "This website no longer has that goal",
        });
      }
    }

    if (!id) {
      const [row] = await context.db
        .insert(alertRules)
        .values(values)
        .returning();

      return row!;
    }

    const existing = await context.db.query.alertRules.findFirst({
      where: eq(alertRules.id, id),
    });

    if (!existing) {
      throw new ORPCError("NOT_FOUND");
    }

    await requireWebsite(context, existing.websiteId, "manage");

    const [row] = await context.db
      .update(alertRules)
      .set(values)
      .where(and(eq(alertRules.id, id)))
      .returning();

    return row!;
  });
