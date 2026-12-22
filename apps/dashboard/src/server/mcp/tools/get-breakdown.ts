import { getMetric } from "@beacon/db-clickhouse";
import { METRIC_TYPES, type MetricType } from "@beacon/shared";
import { z } from "zod";
import { dropsPageviews, filtersInput, rangeInput, toQuery } from "../inputs";
import { defineWebsiteTool, websiteInput } from "../tool";

/** What getMetric's `count` counts for each type; every event of the visitor for the others. */
const COUNTED: Partial<Record<MetricType, string>> = {
  pages: "pageviews",
  titles: "pageviews",
  hostnames: "pageviews",
  referrers: "pageviews",
  referrerUrls: "pageviews",
  utmSource: "pageviews",
  utmMedium: "pageviews",
  utmCampaign: "pageviews",
  utmTerm: "pageviews",
  utmContent: "pageviews",
  entry: "visits",
  exit: "visits",
  channels: "visits",
  events: "events",
  outbound: "clicks",
  downloads: "downloads",
};

export const getBreakdownTool = defineWebsiteTool({
  name: "get_breakdown",
  title: "Get breakdown",
  description:
    "Get the top values of one dimension with their visitors: pages, traffic sources, countries, devices, custom events and more. To explain a change, call it once for each period with the same type and compare the rows; channels, referrers, pages and countries are the usual causes. Visits without a value are left out, so referrers has no direct traffic: channels does.",
  input: z.strictObject({
    ...websiteInput,
    type: z
      .enum(METRIC_TYPES)
      .describe(
        "The dimension. entry and exit are the first and last page of a visit. outbound and downloads are the clicked URLs. events are custom event names.",
      ),
    ...rangeInput,
    limit: z.number().int().min(1).max(100).default(10),
    ...filtersInput,
  }),
  untrusted: "The values in rows",
  run: async (args, website, { clickhouse }) => {
    const { query, period } = toQuery(website, args);
    // One more than asked for shows whether the list is cut short.
    const rows = await getMetric(clickhouse, {
      ...query,
      type: args.type,
      limit: args.limit + 1,
    });

    const countIs = COUNTED[args.type] ?? "pageviews and events";
    const needsPageviews =
      countIs === "pageviews" || args.type === "entry" || args.type === "exit";

    return {
      period,
      type: args.type,
      countIs,
      rows: rows.slice(0, args.limit),
      ...(rows.length > args.limit && {
        note: `Only the top ${args.limit} are listed. Raise limit (at most 100) or add filters to see others.`,
      }),
      ...(rows.length === 0 &&
        needsPageviews &&
        dropsPageviews(args.filters) && {
          note: "A filter on event or prop:<name> matches no pageviews, so this breakdown is empty whatever people did. Use channels, countries or devices, or remove that filter.",
        }),
    };
  },
});
