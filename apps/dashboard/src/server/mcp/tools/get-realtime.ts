import { getRealtime } from "@beacon/db-clickhouse";
import { z } from "zod";
import { defineWebsiteTool, websiteInput } from "../tool";

export const getRealtimeTool = defineWebsiteTool({
  name: "get_realtime",
  title: "Get realtime",
  description:
    "Get the visitors and pageviews of the last 5 minutes and the 10 most visited pages right now. Use it to check whether tracking works at this moment.",
  input: z.strictObject(websiteInput),
  untrusted: "The paths in topPages",
  run: async (_args, website, { clickhouse }) => {
    const { visitors, pageviews, pages } = await getRealtime(
      clickhouse,
      website.id,
    );

    return {
      minutes: 5,
      visitors,
      pageviews,
      topPages: pages.map((p) => ({ path: p.value, visitors: p.visitors })),
    };
  },
});
