import { z } from "zod";
import { listFunnels } from "../../routers/funnels/_queries";
import { defineWebsiteTool, websiteInput } from "../tool";

export const listFunnelsTool = defineWebsiteTool({
  name: "list_funnels",
  title: "List funnels",
  description:
    "List the funnels saved for a website, with their steps and the ID evaluate_funnel needs. A pageview step is a path, where a trailing * matches anything after it. An event step is a custom event name.",
  input: z.strictObject(websiteInput),
  run: async (_args, website, { db }) => ({
    funnels: (await listFunnels(db, website.id)).map((f) => ({
      id: f.id,
      name: f.name,
      steps: f.steps,
      windowSeconds: f.windowSeconds,
    })),
  }),
});
