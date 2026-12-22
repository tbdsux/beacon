import { z } from "zod";
import { evaluateFunnel } from "../../routers/funnels/_queries";
import { filtersInput, percent, rangeInput, toQuery } from "../inputs";
import { defineWebsiteTool, ToolError, websiteInput } from "../tool";

export const evaluateFunnelTool = defineWebsiteTool({
  name: "evaluate_funnel",
  title: "Evaluate funnel",
  description:
    "Get how many visitors reached each step of a saved funnel, in order and within its time window, to see where people drop out. Filters pick the visitors, not the steps.",
  input: z.strictObject({
    ...websiteInput,
    funnelId: z.uuid().describe("A funnel ID from list_funnels."),
    ...rangeInput,
    ...filtersInput,
  }),
  run: async (args, website, ctx) => {
    const { query, period } = toQuery(website, args);
    const result = await evaluateFunnel(ctx, args.funnelId, query);

    if (!result) {
      throw new ToolError(
        "This website has no funnel with that ID. Call list_funnels for the IDs.",
      );
    }

    const { funnel, steps } = result;
    const share = (visitors: number, of = 0) =>
      of === 0 ? null : percent(visitors / of);

    return {
      period,
      name: funnel.name,
      windowSeconds: funnel.windowSeconds,
      steps: steps.map(({ step, visitors }, i) => ({
        ...funnel.steps[i],
        step,
        visitors,
        percentOfFirstStep: share(visitors, steps[0]?.visitors),
        ...(i > 0 && {
          percentOfPreviousStep: share(visitors, steps[i - 1]?.visitors),
        }),
      })),
    };
  },
});
