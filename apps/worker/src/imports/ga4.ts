import { addDays } from "@beacon/db-clickhouse";
import type { MetricType } from "@beacon/shared";
import { GoogleError, type GoogleApi } from "@beacon/shared/server";
import {
  browserName,
  channelName,
  countryCode,
  deviceName,
  languageTag,
  referrerParts,
  systemName,
} from "./names";
import type { ImportReader, ImportWriter } from "./reader";

const CHUNK_DAYS = 90;
/** GA4 allows 250,000; this keeps one answer to a few megabytes. */
const PAGE_ROWS = 50_000;

// GA4 collects these by itself; Beacon counts them as pageviews and visits or not at all.
const AUTOMATIC_EVENTS = [
  "page_view",
  "session_start",
  "first_visit",
  "user_engagement",
  "scroll",
  "click",
  "file_download",
];

type Value = [dimension: MetricType, value: string | null];

interface Report {
  label: string;
  dimensions: string[];
  count: "screenPageViews" | "sessions" | "eventCount";
  filter?: unknown;
  values: (dimensions: string[]) => Value[];
}

const simple = (
  label: string,
  type: MetricType,
  dimension: string,
  map: (value: string) => string | null = (v) => v,
  count: Report["count"] = "screenPageViews",
): Report => ({
  label,
  dimensions: [dimension],
  count,
  values: ([value = ""]) => [[type, map(value)]],
});

const eventIs = (name: string) => ({
  filter: {
    fieldName: "eventName",
    stringFilter: { matchType: "EXACT", value: name },
  },
});

/** The day's totals come from their own request; these are the breakdowns. Exit pages do not exist in GA4. */
function reports(domain: string): Report[] {
  const own = domain.toLowerCase().replace(/^www\./, "");

  return [
    simple("pages", "pages", "pagePath"),
    simple("entry pages", "entry", "landingPage", undefined, "sessions"),
    simple("page titles", "titles", "pageTitle"),
    simple("hostnames", "hostnames", "hostName"),
    simple(
      "channels",
      "channels",
      "sessionDefaultChannelGroup",
      channelName,
      "sessions",
    ),
    {
      label: "referrers",
      dimensions: ["pageReferrer", "hostName"],
      count: "screenPageViews",
      // Most referrers are the site's own pages; leave them at Google. Only the host counts:
      // "box.com" is also in "dropbox.com" and in the query of a redirect.
      filter: {
        notExpression: {
          filter: {
            fieldName: "pageReferrer",
            stringFilter: {
              matchType: "PARTIAL_REGEXP",
              value: `^https?://(www\\.)?${own.replaceAll(".", "\\.")}([:/?#]|$)`,
            },
          },
        },
      },
      values: ([referrer = "", hostName = ""]) => {
        const parts = referrerParts(referrer);

        // Like ingest: a move within one of the site's other hosts is no referral either.
        return parts &&
          parts.host !== own &&
          parts.host !== hostName.toLowerCase().replace(/^www\./, "")
          ? [
              ["referrers", parts.host],
              ["referrerUrls", parts.url],
            ]
          : [];
      },
    },
    simple("UTM sources", "utmSource", "sessionManualSource"),
    simple("UTM mediums", "utmMedium", "sessionManualMedium"),
    simple("UTM campaigns", "utmCampaign", "sessionManualCampaignName"),
    simple("UTM terms", "utmTerm", "sessionManualTerm"),
    simple("UTM contents", "utmContent", "sessionManualAdContent"),
    simple("countries", "countries", "countryId", countryCode),
    simple("regions", "regions", "region"),
    simple("cities", "cities", "city"),
    simple("languages", "languages", "languageCode", languageTag),
    simple("browsers", "browsers", "browser", browserName),
    simple("operating systems", "os", "operatingSystem", systemName),
    {
      label: "operating system versions",
      dimensions: ["operatingSystem", "operatingSystemVersion"],
      count: "screenPageViews",
      values: ([os = "", version = ""]) =>
        /^\d/.test(version)
          ? [["osVersions", `${systemName(os)} ${version}`]]
          : [],
    },
    simple("devices", "devices", "deviceCategory", deviceName),
    simple("screens", "screens", "screenResolution"),
    {
      label: "events",
      dimensions: ["eventName"],
      count: "eventCount",
      filter: {
        notExpression: {
          filter: {
            fieldName: "eventName",
            inListFilter: { values: AUTOMATIC_EVENTS },
          },
        },
      },
      values: ([name = ""]) =>
        AUTOMATIC_EVENTS.includes(name) ? [] : [["events", name]],
    },
    {
      ...simple(
        "outbound links",
        "outbound",
        "linkUrl",
        undefined,
        "eventCount",
      ),
      filter: eventIs("click"),
    },
    {
      ...simple("downloads", "downloads", "linkUrl", undefined, "eventCount"),
      filter: eventIs("file_download"),
    },
  ];
}

const isoDay = (yyyymmdd: string) =>
  yyyymmdd.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

const number = (value: string | undefined) => {
  const n = Number(value);

  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * One step per report and 90 days, over the Data API's daily rows. GA4 keeps no bounces of its own:
 * a session that was not engaged counts as one.
 */
export function ga4Reader(
  api: Pick<GoogleApi, "runGa4Report">,
  input: {
    propertyId: string;
    startDate: string;
    endDate: string;
    domain: string;
  },
): ImportReader {
  const breakdowns = reports(input.domain);
  const chunks: { startDate: string; endDate: string }[] = [];

  for (
    let startDate = input.startDate;
    startDate <= input.endDate;
    startDate = addDays(startDate, CHUNK_DAYS)
  ) {
    const last = addDays(startDate, CHUNK_DAYS - 1);

    chunks.push({
      startDate,
      endDate: last < input.endDate ? last : input.endDate,
    });
  }

  async function* rowsOf(
    range: (typeof chunks)[number],
    dimensions: string[],
    metrics: string[],
    out: ImportWriter,
    filter?: unknown,
  ) {
    const names = ["date", ...dimensions];

    for (let offset = 0; ; offset += PAGE_ROWS) {
      const report = await api.runGa4Report(input.propertyId, {
        dateRanges: [range],
        dimensions: names.map((name) => ({ name })),
        metrics: metrics.map((name) => ({ name })),
        ...(filter ? { dimensionFilter: filter } : {}),
        // A fixed order, or rows could move between pages.
        orderBys: names.map((dimensionName) => ({
          dimension: { dimensionName },
        })),
        limit: PAGE_ROWS,
        offset,
      });

      if (report.metadata.subjectToThresholding) {
        out.note(
          "Google Analytics left out small numbers to protect visitors' privacy.",
        );
      }

      if (report.metadata.dataLossFromOtherRow) {
        out.note(
          'Google Analytics grouped some rare values under "(other)"; they count in the totals only.',
        );
      }

      for (const row of report.rows) {
        yield {
          date: isoDay(row.dimensionValues[0]?.value ?? ""),
          values: row.dimensionValues.slice(1).map((v) => v.value),
          metrics: row.metricValues.map((v) => number(v.value)),
        };
      }

      if (report.rows.length === 0 || offset + PAGE_ROWS >= report.rowCount) {
        return;
      }
    }
  }

  async function readTotals(range: (typeof chunks)[number], out: ImportWriter) {
    const metrics = [
      "totalUsers",
      "screenPageViews",
      "sessions",
      "engagedSessions",
      "averageSessionDuration",
    ];

    for await (const { date, metrics: m } of rowsOf(range, [], metrics, out)) {
      const [visitors = 0, count = 0, visits = 0, engaged = 0, average = 0] = m;

      await out.total({
        date,
        visitors,
        count,
        visits,
        bounces: Math.max(0, visits - engaged),
        duration: Math.round(average * visits),
      });
    }
  }

  async function readBreakdown(
    range: (typeof chunks)[number],
    report: Report,
    out: ImportWriter,
  ) {
    const metrics = ["totalUsers", report.count];

    for await (const row of rowsOf(
      range,
      report.dimensions,
      metrics,
      out,
      report.filter,
    )) {
      const [visitors = 0, count = 0] = row.metrics;

      for (const [dimension, value] of report.values(row.values)) {
        await out.add({ date: row.date, dimension, value, visitors, count });
      }
    }
  }

  const perChunk = breakdowns.length + 1;

  return {
    steps: chunks.length * perChunk,
    async read(step, out) {
      const range = chunks[Math.floor(step / perChunk)]!;
      const report = breakdowns[(step % perChunk) - 1];

      if (!report) {
        await readTotals(range, out);

        return;
      }

      try {
        await readBreakdown(range, report, out);
      } catch (error) {
        // The totals came through, so access is fine: only this report is refused. Go on without it.
        if (!(error instanceof GoogleError) || error.kind !== "rejected") {
          throw error;
        }

        out.note(
          `Google Analytics did not return ${report.label}: ${error.message}`,
        );
      }
    },
  };
}
