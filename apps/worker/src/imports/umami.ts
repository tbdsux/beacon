import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { MetricType } from "@beacon/shared";
import { importTestServer } from "@beacon/shared/server";
import { UnrecoverableError } from "bullmq";
import { z } from "zod";
import { publicLookup } from "../lib/webhook";
import {
  browserName,
  channelName,
  countryCode,
  deviceName,
  languageTag,
  referrerParts,
  systemName,
} from "./names";
import {
  ImportError,
  SourceDownError,
  WaitError,
  type ImportReader,
} from "./reader";

const CLOUD_API = "https://api.umami.is/v1";
/** Umami Cloud allows 50 calls in 15 seconds per API key. */
const CLOUD_INTERVAL_MS = 320;
const RATE_LIMIT_WAIT_MS = 15_000;
const MAX_ANSWER_BYTES = 20 * 1024 * 1024;
/**
 * shortcut: Umami sorts by visitors and visits only, so rows with equal numbers can swap places
 * between two pages; sort here if a site has more different values than this in one day.
 */
const PAGE_ROWS = 10_000;
const PARALLEL = 4;

/** Umami's metric types with what each becomes here. Regions are codes there, so they are left out. */
const METRICS: [
  type: string,
  dimension: MetricType,
  map?: (name: string) => string | null,
][] = [
  ["path", "pages"],
  ["entry", "entry"],
  ["exit", "exit"],
  ["title", "titles"],
  ["hostname", "hostnames"],
  ["channel", "channels", channelName],
  ["referrer", "referrers", (v) => referrerParts(v)?.host ?? null],
  ["utmSource", "utmSource"],
  ["utmMedium", "utmMedium"],
  ["utmCampaign", "utmCampaign"],
  ["utmTerm", "utmTerm"],
  ["utmContent", "utmContent"],
  ["country", "countries", countryCode],
  ["city", "cities"],
  ["language", "languages", languageTag],
  ["browser", "browsers", browserName],
  ["os", "os", systemName],
  ["device", "devices", deviceName],
  ["screen", "screens"],
  ["event", "events"],
];

// Postgres-backed servers send counts as strings.
const count = z.coerce.number().nonnegative().catch(0);

const statsSchema = z.object({
  pageviews: count,
  visitors: count,
  visits: count,
  bounces: count,
  totaltime: count,
});

const metricsSchema = z.array(
  z.object({
    name: z.string().nullish(),
    pageviews: count,
    visitors: count,
    visits: count,
  }),
);

const dateRangeSchema = z.object({
  startDate: z.coerce.date().nullish(),
  endDate: z.coerce.date().nullish(),
});

/** The API behind the address of an Umami dashboard. */
export function umamiApiUrl(dashboardUrl: string): string {
  const url = new URL(dashboardUrl);

  return url.hostname === "cloud.umami.is" || url.hostname === "api.umami.is"
    ? CLOUD_API
    : `${url.origin}${url.pathname.replace(/\/(api\/?)?$/, "")}/api`;
}

/** GET without redirects, to public addresses only, reading at most MAX_ANSWER_BYTES. */
function get(
  url: URL,
  apiKey: string,
): Promise<{ status: number; retryAfter: number; body: string }> {
  // The fake server of the tests is the one address allowed to be local and plain HTTP.
  const test = url.origin === importTestServer();

  return new Promise((resolve, reject) => {
    const req = (test ? httpRequest : httpsRequest)(
      url,
      {
        headers: {
          accept: "application/json",
          authorization: `Bearer ${apiKey}`,
          "user-agent": "Beacon-Import",
        },
        ...(test ? {} : { lookup: publicLookup }),
        agent: false,
        signal: AbortSignal.timeout(60_000),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let bytes = 0;

        res.on("data", (chunk: Buffer) => {
          bytes += chunk.length;

          if (bytes > MAX_ANSWER_BYTES) {
            res.destroy(new ImportError("Umami sent a very large answer"));
          } else {
            chunks.push(chunk);
          }
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            retryAfter: Number(res.headers["retry-after"]),
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
        res.on("error", reject);
      },
    );

    req.on("error", (error) =>
      // Refused addresses keep their own error; the rest is the network.
      reject(
        error instanceof UnrecoverableError
          ? error
          : new SourceDownError(
              "Umami did not answer. Check that the address is reachable from the internet.",
              { cause: error },
            ),
      ),
    );
    req.end();
  });
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

export function umamiApi(input: {
  url: string;
  websiteId: string;
  apiKey: string;
}) {
  const base = `${umamiApiUrl(input.url)}/websites/${encodeURIComponent(input.websiteId)}`;
  const interval = base.startsWith(CLOUD_API) ? CLOUD_INTERVAL_MS : 0;
  let nextCall = 0;

  async function call<T>(
    path: string,
    params: Record<string, string | number>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const now = Date.now();
    const at = Math.max(now, nextCall);

    nextCall = at + interval;

    if (at > now) {
      await new Promise((resolve) => {
        setTimeout(resolve, at - now);
      });
    }

    const url = new URL(`${base}/${path}`);

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }

    const { status, retryAfter, body } = await get(url, input.apiKey);

    if (status === 429) {
      throw new WaitError(
        retryAfter > 0 ? retryAfter * 1000 : RATE_LIMIT_WAIT_MS,
      );
    }

    if (status === 401 || status === 403) {
      throw new ImportError(
        "Umami refused the API key. Check that it is right and can read this website.",
      );
    }

    if (status >= 500 || status === 408) {
      throw new SourceDownError(`Umami answered ${status}`);
    }

    const parsed = schema.safeParse(status === 200 ? parseJson(body) : null);

    if (!parsed.success) {
      throw new ImportError(
        `Umami has no ${path} answer for this website (status ${status}). Check the address and website ID; self-hosted Umami needs version 3.4 or later.`,
      );
    }

    return parsed.data;
  }

  return {
    dateRange: () => call("daterange", {}, dateRangeSchema),
    stats: (startAt: number, endAt: number) =>
      call("stats", { startAt, endAt }, statsSchema),
    metrics: (type: string, startAt: number, endAt: number, offset: number) =>
      call(
        "metrics/expanded",
        { type, startAt, endAt, limit: PAGE_ROWS, offset },
        metricsSchema,
      ),
  };
}

export type UmamiApi = ReturnType<typeof umamiApi>;

export interface ImportDay {
  date: string;
  /** Unix ms; `end` is the next day's start. */
  start: number;
  end: number;
}

/** One step per day: Umami only gives a day's visitors and breakdowns when asked for that day alone. */
export function umamiReader(
  api: Pick<UmamiApi, "stats" | "metrics">,
  days: ImportDay[],
): ImportReader {
  return {
    steps: days.length,
    async read(step, out) {
      const { date, start, end } = days[step]!;
      // Umami's endAt is included.
      const last = end - 1;
      const stats = await api.stats(start, last);

      if (stats.pageviews + stats.visitors === 0) {
        return;
      }

      await out.total({
        date,
        visitors: stats.visitors,
        count: stats.pageviews,
        visits: stats.visits,
        bounces: stats.bounces,
        duration: Math.round(stats.totaltime),
      });

      const readMetric = async ([
        type,
        dimension,
        map = (name: string) => name,
      ]: (typeof METRICS)[number]) => {
        const byVisit = ["entry", "exit", "channel"].includes(type);

        for (let offset = 0; ; offset += PAGE_ROWS) {
          const page = await api.metrics(type, start, last, offset);

          for (const row of page) {
            await out.add({
              date,
              dimension,
              value: row.name ? map(row.name) : null,
              visitors: row.visitors,
              count: byVisit ? row.visits : row.pageviews,
            });
          }

          if (page.length < PAGE_ROWS) {
            return;
          }
        }
      };

      for (let i = 0; i < METRICS.length; i += PARALLEL) {
        await Promise.all(METRICS.slice(i, i + PARALLEL).map(readMetric));
      }
    },
  };
}
