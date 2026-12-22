import {
  addDays,
  type SearchReport,
  type SearchStatsRow,
} from "@beacon/db-clickhouse";
import type { GoogleApi, SearchAnalyticsRow } from "@beacon/shared/server";

/** Search Console keeps 16 months. */
const HISTORY_DAYS = 490;
/** Google publishes a day 2 to 3 days late and may still correct it, so the last ones are read again. */
const REREAD_DAYS = 10;
/** The API's maximum. */
const PAGE_ROWS = 25_000;

type Api = Pick<GoogleApi, "querySearchAnalytics">;
type Dimension = "date" | "query" | "page";

const REPORTS: {
  report: SearchReport;
  dimensions: Dimension[];
}[] = [
  { report: "query", dimensions: ["query"] },
  { report: "page", dimensions: ["page"] },
  { report: "pair", dimensions: ["query", "page"] },
];

export interface SearchStore {
  /** Days in ClickHouse; `complete` is false for one whose sync was cut short. */
  days(): Promise<{ date: string; complete: boolean }[]>;
  insert(rows: SearchStatsRow[]): Promise<void>;
  /** Deletes rows of `date` written before `syncedAt`: what Google no longer reports for it. */
  deleteOlder(date: string, syncedAt: Date): Promise<void>;
  /** Returns false when the property was unlinked meanwhile. */
  progress(percent: number): Promise<boolean>;
}

/** All rows of one report. Google may return short pages, so only an empty one is the end. */
async function* pagesOf(
  api: Api,
  siteUrl: string,
  range: { startDate: string; endDate: string },
  dimensions: Dimension[],
): AsyncGenerator<SearchAnalyticsRow[]> {
  for (let startRow = 0; ; startRow += PAGE_ROWS) {
    const { rows } = await api.querySearchAnalytics(siteUrl, {
      ...range,
      dimensions,
      type: "web",
      rowLimit: PAGE_ROWS,
      startRow,
    });

    if (rows.length === 0) {
      return;
    }

    yield rows;
  }
}

export interface SyncInput {
  websiteId: string;
  linkId: string;
  siteUrl: string;
  /** Today in Pacific time, Google's clock for dates. */
  today: string;
  /** 0 keeps data forever. */
  retentionDays: number;
}

/**
 * Fetches the days that are missing or recent, newest first so that the tab fills up from today
 * back. Every day is written anew before its older rows go, and its total comes last to mark it
 * complete: a sync can stop anywhere and the next one carries on.
 */
export async function syncSearchStats(
  api: Api,
  store: SearchStore,
  input: SyncInput,
  shouldPause: () => boolean,
): Promise<"done" | "paused" | "deleted"> {
  const history =
    input.retentionDays > 0
      ? Math.min(HISTORY_DAYS, input.retentionDays - 1)
      : HISTORY_DAYS;
  const totals: { date: string; row: SearchAnalyticsRow }[] = [];

  // Days without a total have nothing to fetch, so this one request settles how far history goes.
  for await (const rows of pagesOf(
    api,
    input.siteUrl,
    { startDate: addDays(input.today, -history), endDate: input.today },
    ["date"],
  )) {
    totals.push(...rows.map((row) => ({ date: row.keys[0] ?? "", row })));
  }

  const stored = new Map(
    (await store.days()).map((d) => [d.date, d.complete] as const),
  );
  const reread = addDays(input.today, -REREAD_DAYS);
  const todo = totals
    .filter(({ date }) => date >= reread || !stored.get(date))
    .toSorted((a, b) => b.date.localeCompare(a.date));

  for (const [i, { date, row }] of todo.entries()) {
    if (shouldPause()) {
      return "paused";
    }

    const syncedAt = new Date();
    const toRow = (
      report: SearchReport,
      dimensions: Dimension[],
      from: SearchAnalyticsRow,
    ): SearchStatsRow => ({
      website_id: input.websiteId,
      link_id: input.linkId,
      date,
      report,
      query: from.keys[dimensions.indexOf("query")] ?? "",
      page: from.keys[dimensions.indexOf("page")] ?? "",
      clicks: from.clicks,
      impressions: from.impressions,
      position: from.position,
      synced_at: syncedAt,
    });

    await Promise.all(
      REPORTS.map(async ({ report, dimensions }) => {
        for await (const rows of pagesOf(
          api,
          input.siteUrl,
          { startDate: date, endDate: date },
          dimensions,
        )) {
          await store.insert(rows.map((r) => toRow(report, dimensions, r)));
        }
      }),
    );

    if (stored.has(date)) {
      await store.deleteOlder(date, syncedAt);
    }

    await store.insert([toRow("total", [], row)]);

    if (!(await store.progress(Math.floor(((i + 1) / todo.length) * 100)))) {
      return "deleted";
    }
  }

  return "done";
}
