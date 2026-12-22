import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "../analytics/_range";
import { evaluateFunnel } from "./_queries";

export const evaluate = authedProcedure
  .input(rangeInputSchema.and(z.object({ funnelId: z.uuid() })))
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    const result = await evaluateFunnel(
      context,
      input.funnelId,
      toRange(input),
    );

    if (!result) {
      throw new ORPCError("NOT_FOUND");
    }

    return result.steps;
  });
