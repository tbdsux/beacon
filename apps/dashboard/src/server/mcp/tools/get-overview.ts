import { getOverview, type Overview } from "@beacon/db-clickhouse";
import { z } from "zod";
import { delta } from "@/lib/format";
import { toRange } from "../../routers/analytics/_range";
import {
  describePeriod,
  filtersInput,
  percent,
  rangeInput,
  shift,
  toQuery,
} from "../inputs";
import { importedNote, withNotes } from "../notes";
import { defineWebsiteTool, ToolError, websiteInput } from "../tool";

const totals = (o: Overview) => ({
  pageviews: o.pageviews,
  visitors: o.visitors,
  visits: o.visits,
  bounceRatePercent: percent(o.bounceRate),
  avgVisitSeconds: Math.round(o.avgDuration),
});

function change(current: number, previous: number): number | null {
  const ratio = delta(current, previous);

  return ratio === null ? null : percent(ratio);
}

export const getOverviewTool = defineWebsiteTool({
  name: "get_overview",
  title: "Get overview",
  description:
    "Get a website's totals for a period: pageviews, unique visitors, visits, bounce rate and average visit length, which is the time its pages were in use. Set compare to also get an earlier period and the change between them. Start here to see whether traffic really changed.",
  input: z.strictObject({
    ...websiteInput,
    ...rangeInput,
    compare: z
      .enum(["previousPeriod", "previousWeek"])
      .optional()
      .describe(
        "previousPeriod: the period of the same length right before. previousWeek: the same weekdays and hours 7 days earlier, best for a single day because traffic varies by weekday (at most 7 days). For any other period, call this tool again.",
      ),
    ...filtersInput,
  }),
  run: async (args, website, ctx) => {
    const { clickhouse } = ctx;
    const now = Date.now();
    const { query, range, previous, timeZone, period } = toQuery(
      website,
      args,
      now,
    );

    if (!args.compare) {
      return {
        period,
        ...totals(await getOverview(clickhouse, query)),
        ...withNotes(await importedNote(ctx, query, timeZone)),
      };
    }

    const earlier =
      args.compare === "previousWeek" ? shift(range, 7, timeZone) : previous;

    if (Date.parse(earlier.to) > Date.parse(range.from)) {
      throw new ToolError(
        "compare: previousWeek needs a period of at most 7 days. Use previousPeriod for longer ones.",
      );
    }

    const [current, before] = await Promise.all([
      getOverview(clickhouse, query),
      getOverview(
        clickhouse,
        toRange({
          websiteId: website.id,
          ...earlier,
          filters: query.filters ?? {},
        }),
      ),
    ]);

    return {
      period,
      ...totals(current),
      comparedTo: {
        period: describePeriod(earlier, timeZone, now),
        ...totals(before),
      },
      // null when there is no data to compare.
      changePercent: {
        pageviews: change(current.pageviews, before.pageviews),
        visitors: change(current.visitors, before.visitors),
        visits: change(current.visits, before.visits),
        avgVisitSeconds: change(current.avgDuration, before.avgDuration),
      },
      bounceRateChangePoints:
        current.visits > 0 && before.visits > 0
          ? percent(current.bounceRate - before.bounceRate)
          : null,
      ...withNotes(
        !period.complete &&
          "The period is still running, so its totals are lower than a full period's. Compare complete periods before calling this a drop.",
        await importedNote(
          ctx,
          { ...query, from: new Date(earlier.from) },
          timeZone,
        ),
      ),
    };
  },
});
