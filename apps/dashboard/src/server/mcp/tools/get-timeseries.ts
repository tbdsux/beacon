import { getTimeseries } from "@beacon/db-clickhouse";
import { z } from "zod";
import { granularityFor } from "../../routers/analytics/_range";
import { filtersInput, localTime, rangeInput, toQuery } from "../inputs";
import { defineWebsiteTool, ToolError, websiteInput } from "../tool";

const MAX_HOURLY_DAYS = 14;

export const getTimeseriesTool = defineWebsiteTool({
  name: "get_timeseries",
  title: "Get timeseries",
  description:
    "Get pageviews and unique visitors over time, to find when a change began. Each point's t is when its hour, day or month starts on the website's clock. Points without traffic are included as zeros, and points still to come are left out. When period.complete is false, the last point is still filling up. Visitors are unique within a point, so don't add them up: use get_overview for a total.",
  input: z.strictObject({
    ...websiteInput,
    ...rangeInput,
    granularity: z
      .enum(["hour", "day", "month"])
      .optional()
      .describe(
        `Size of each point. Default: hour up to 2 days, day up to 120 days, then month. hour works for up to ${MAX_HOURLY_DAYS} days.`,
      ),
    ...filtersInput,
  }),
  run: async (args, website, { clickhouse }) => {
    const now = Date.now();
    const { query, period, timeZone } = toQuery(website, args, now);
    const granularity = args.granularity ?? granularityFor(query);
    const days = (query.to.getTime() - query.from.getTime()) / 86_400_000;

    // A day may have 25 hours.
    if (granularity === "hour" && days > MAX_HOURLY_DAYS + 0.1) {
      throw new ToolError(
        `Hourly points cover at most ${MAX_HOURLY_DAYS} days. Use a shorter period or granularity: day.`,
      );
    }

    const points = await getTimeseries(clickhouse, {
      ...query,
      timeZone,
      granularity,
    });
    const clock = localTime(now, timeZone).slice(0, 19);

    return {
      period,
      granularity,
      // The query fills the whole period, and zeros for hours to come would look like an outage.
      points: points.filter((p) => p.t <= clock),
    };
  },
});
