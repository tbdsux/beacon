import { getWebVitals } from "@beacon/db-clickhouse";
import { z } from "zod";
import { filtersInput, percent, rangeInput, toQuery } from "../inputs";
import { withNotes } from "../notes";
import { defineWebsiteTool, ToolError, websiteInput } from "../tool";

/** getWebVitals returns at most this many page rows. */
const PAGE_LIMIT = 40;

/** CLS is a score, the others are milliseconds. */
const p75 = (metric: string, value: number) =>
  metric === "CLS"
    ? { p75: Math.round(value * 1000) / 1000, unit: "score" }
    : { p75: Math.round(value), unit: "ms" };

export const getWebVitalsTool = defineWebsiteTool({
  name: "get_web_vitals",
  title: "Get Web Vitals",
  description:
    "Get loading speed and responsiveness as real visitors had them: LCP, INP, CLS and TTFB at the 75th percentile, with the share of page loads rated good, needs improvement and poor, then the same per page. Can only be filtered by path, browser, device and country.",
  input: z.strictObject({ ...websiteInput, ...rangeInput, ...filtersInput }),
  untrusted: "The paths in pages",
  run: async (args, website, { clickhouse }) => {
    const { query, period } = toQuery(website, args);
    const vitals = await getWebVitals(clickhouse, query);

    if (vitals.unsupportedFilter) {
      throw new ToolError(
        "Web Vitals can only be filtered by path, browser, device and country. Remove the other filters.",
      );
    }

    return {
      period,
      summary: vitals.summary.map((v) => ({
        metric: v.metric,
        ...p75(v.metric, v.p75),
        pageLoads: v.samples,
        goodPercent: percent(v.good / v.samples),
        needsImprovementPercent: percent(v.needsImprovement / v.samples),
        poorPercent: percent(v.poor / v.samples),
      })),
      pages: vitals.pages.map((v) => ({
        path: v.path,
        metric: v.metric,
        ...p75(v.metric, v.p75),
        pageLoads: v.samples,
      })),
      ...withNotes(
        vitals.pages.length >= PAGE_LIMIT &&
          `pages lists the ${PAGE_LIMIT} rows with the most page loads. Filter by path to see another page.`,
        !website.trackWebVitals &&
          "Web Vitals collection is off for this website, so there may be no recent page loads.",
      ),
    };
  },
});
