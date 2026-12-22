import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addDays, type ImportedRow } from "@beacon/db-clickhouse";
import { createGoogleApi, encryptSecret } from "@beacon/shared/server";
import {
  FAKE_CLIENT,
  FAKE_PROPERTY,
  FAKE_UMAMI_KEY,
  FAKE_UMAMI_WEBSITE,
  plausibleExport,
  startFakeSources,
  storedZip,
} from "@beacon/shared/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { WorkerDeps } from "../lib/deps";
import { ga4Reader } from "./ga4";
import { browserName, channelName, referrerParts, systemName } from "./names";
import { withReader } from "./open";
import { plausibleReader } from "./plausible";
import { ImportWriter, type ImportReader } from "./reader";
import { umamiApi, umamiApiUrl, umamiReader } from "./umami";

let fake: Awaited<ReturnType<typeof startFakeSources>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeSources();
  dir = await mkdtemp(join(tmpdir(), "beacon-imports-"));
  vi.stubEnv("IMPORT_TEST_SERVER", fake.url);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
  await rm(dir, { recursive: true });
});

async function readAll(reader: ImportReader) {
  const rows: ImportedRow[] = [];
  const issues: string[] = [];
  let skipped = 0;

  for (let step = 0; step < reader.steps; step++) {
    const out = new ImportWriter((batch) => {
      rows.push(...batch);

      return Promise.resolve();
    });

    await reader.read(step, out);
    await out.flush();
    issues.push(...out.tally.issues);
    skipped += out.tally.skipped;
  }

  return {
    issues,
    skipped,
    of: (dimension: ImportedRow["dimension"], date?: string) =>
      rows.filter(
        (r) => r.dimension === dimension && (!date || r.date === date),
      ),
  };
}

const today = new Date().toISOString().slice(0, 10);
const yesterday = addDays(today, -1);

describe("names", () => {
  it("maps other tools' names to Beacon's", () => {
    expect(browserName("edge-chromium")).toBe("Edge");
    expect(browserName("Chrome")).toBe("Chrome");
    expect(systemName("Windows 10")).toBe("Windows");
    expect(systemName("Macintosh")).toBe("macOS");
    expect(channelName("organicSearch")).toBe("Organic search");
    expect(channelName("Organic Search")).toBe("Organic search");
    expect(browserName("constructor")).toBe("Constructor");
  });

  it("splits referrers and ignores app names", () => {
    expect(referrerParts("www.google.com/search?q=secret")).toEqual({
      host: "google.com",
      url: "google.com/search",
    });
    expect(referrerParts("Direct / None")).toBeNull();
  });
});

describe("GA4", () => {
  function api() {
    // Skips the consent page: a refresh token the fake knows is enough here.
    fake.state.refreshTokens.set("refresh", "scope");

    return createGoogleApi({ ...FAKE_CLIENT, testServer: fake.url }, "refresh");
  }

  it("reads totals and breakdowns over several 90-day chunks", async () => {
    const reader = ga4Reader(api(), {
      propertyId: FAKE_PROPERTY.replace("properties/", ""),
      startDate: fake.state.firstDay,
      endDate: yesterday,
      domain: "example.com",
    });
    const read = await readAll(reader);
    const [total] = read.of("", yesterday);

    // The fake has 100 days.
    expect(read.of("")).toHaveLength(100);
    expect(new Set(read.of("").map((r) => r.date)).size).toBe(100);
    expect(total).toMatchObject({
      visits: total!.visitors + 5,
      // Sessions that were not engaged.
      bounces: 10,
      duration: Math.round(61.5 * (total!.visitors + 5)),
    });
    expect(read.of("channels", yesterday).map((r) => r.value)).toEqual([
      "Organic search",
      "Direct",
      "Referral",
    ]);
    expect(read.of("countries", yesterday).map((r) => r.value)).toEqual([
      "US",
      "DE",
    ]);
    expect(read.of("utmSource")).toEqual([]);
    expect(read.of("referrerUrls", yesterday)[0]?.value).toBe(
      "news.ycombinator.com/item",
    );
  });

  it("leaves out the site's own pages as referrers, and nobody else's", async () => {
    const real = api();
    // The report filter at work, which the fake server doesn't know.
    const sent = {
      runGa4Report: async (
        id: string,
        body: Parameters<typeof real.runGa4Report>[1],
      ) => {
        if (body.dimensions[1]?.name !== "pageReferrer") {
          return real.runGa4Report(id, { ...body, limit: 0 });
        }

        const { value } = (
          body.dimensionFilter as {
            notExpression: { filter: { stringFilter: { value: string } } };
          }
        ).notExpression.filter.stringFilter;

        expect(body.dimensions[2]?.name).toBe("hostName");

        const rows = [
          ["https://box.com/", "box.com"],
          ["https://www.box.com/files", "box.com"],
          ["http://box.com?a=1", "box.com"],
          ["https://app.box.com/files", "app.box.com"],
          ["https://app.box.com/files", "box.com"],
          ["https://dropbox.com/", "box.com"],
          ["https://google.com/url?url=https://box.com/", "box.com"],
          ["https://boxxcom.example/", "box.com"],
        ]
          .filter(([referrer]) => !new RegExp(value, "i").test(referrer!))
          .map((values) => ({
            dimensionValues: ["20260101", ...values].map((v) => ({ value: v })),
            metricValues: [{ value: "1" }, { value: "2" }],
          }));

        return {
          rows,
          rowCount: rows.length,
          metadata: {
            dataLossFromOtherRow: false,
            subjectToThresholding: false,
          },
        };
      },
    };
    const read = await readAll(
      ga4Reader(sent, {
        propertyId: FAKE_PROPERTY.replace("properties/", ""),
        startDate: yesterday,
        endDate: yesterday,
        domain: "box.com",
      }),
    );

    expect(read.of("referrers").map((r) => r.value)).toEqual([
      "app.box.com",
      "dropbox.com",
      "google.com",
      "boxxcom.example",
    ]);
  });

  it("goes on without a report Google refuses, but not without the totals", async () => {
    const real = api();
    const refusing = (field: string) => ({
      runGa4Report: (
        id: string,
        body: Parameters<typeof real.runGa4Report>[1],
      ) =>
        body.dimensions.some((d) => d.name === field) ||
        (field === "totals" && body.dimensions.length === 1)
          ? real.runGa4Report("999", body)
          : real.runGa4Report(id, body),
    });
    const input = {
      propertyId: FAKE_PROPERTY.replace("properties/", ""),
      startDate: yesterday,
      endDate: yesterday,
      domain: "example.com",
    };
    const partial = await readAll(ga4Reader(refusing("city"), input));

    expect(partial.issues[0]).toMatch(/did not return cities/);
    expect(partial.of("")).toHaveLength(1);
    await expect(
      readAll(ga4Reader(refusing("totals"), input)),
    ).rejects.toMatchObject({ kind: "rejected" });
  });
});

describe("Umami", () => {
  const input = () => ({
    url: `${fake.url}/umami/`,
    websiteId: FAKE_UMAMI_WEBSITE,
    apiKey: FAKE_UMAMI_KEY,
  });

  it("finds the API behind a dashboard address", () => {
    expect(umamiApiUrl("https://cloud.umami.is/analytics/eu")).toBe(
      "https://api.umami.is/v1",
    );
    expect(umamiApiUrl("https://stats.example.com/umami/")).toBe(
      "https://stats.example.com/umami/api",
    );
  });

  it("reads a day's totals and breakdowns, and skips empty days", async () => {
    const start = Date.parse(yesterday);
    const read = await readAll(
      umamiReader(umamiApi(input()), [
        {
          date: "2020-01-01",
          start: 1_577_836_800_000,
          end: 1_577_923_200_000,
        },
        { date: yesterday, start, end: start + 86_400_000 },
      ]),
    );
    const [total] = read.of("");

    expect(read.of("")).toHaveLength(1);
    expect(total).toMatchObject({
      date: yesterday,
      count: total!.visitors * 2,
      visits: total!.visitors + 2,
    });
    expect(read.of("browsers").map((r) => r.value)).toEqual([
      "Chrome",
      "Safari",
    ]);
    expect(read.of("devices").map((r) => r.value)).toEqual([
      "desktop",
      "mobile",
    ]);
  });

  it("counts visits for channels and entry pages, pageviews for the rest", async () => {
    const start = Date.parse(yesterday);
    const read = await readAll(
      umamiReader(umamiApi(input()), [
        { date: yesterday, start, end: start + 86_400_000 },
      ]),
    );

    // The fake has two pageviews for every visit.
    for (const dimension of ["channels", "entry"] as const) {
      const [row] = read.of(dimension);

      expect(row?.count).toBe(row?.visitors);
    }

    expect(read.of("pages")[0]!.count).toBeGreaterThan(
      read.of("pages")[0]!.visitors,
    );
  });

  it("reads all of a busy day's values in one page, since Umami's order is not fixed", async () => {
    const limits: string[] = [];
    const start = Date.parse(yesterday);
    const values = Array.from({ length: 800 }, (_, i) => ({
      name: `/post-${i}`,
      pageviews: 1,
      visitors: 1,
      visits: 1,
    }));
    const read = await readAll(
      umamiReader(
        {
          stats: umamiApi(input()).stats,
          metrics: (type, _start, _end, offset) => {
            limits.push(`${type} ${offset}`);

            return Promise.resolve(
              type === "path" && offset === 0 ? values : [],
            );
          },
        },
        [{ date: yesterday, start, end: start + 86_400_000 }],
      ),
    );

    expect(limits.filter((l) => l.startsWith("path"))).toEqual(["path 0"]);
    expect(read.of("pages")).toHaveLength(800);
  });

  it("sees a first day in 1970 as no data", async () => {
    const { firstDay } = fake.state;

    fake.state.firstDay = "1970-01-01";

    try {
      await expect(
        withReader(
          { env: { AUTH_SECRET: "a secret for tests" } } as WorkerDeps,
          {
            source: "umami",
            config: {
              umamiUrl: input().url,
              umamiWebsiteId: input().websiteId,
            },
            secretEncrypted: encryptSecret(
              input().apiKey,
              "a secret for tests",
            ),
          } as Parameters<typeof withReader>[1],
          { timezone: "UTC" } as Parameters<typeof withReader>[2],
          () => Promise.resolve(),
        ),
      ).rejects.toThrow(/has no data/);
    } finally {
      fake.state.firstDay = firstDay;
    }
  });

  it("explains a refused key and never calls private addresses", async () => {
    await expect(
      umamiApi({ ...input(), apiKey: "wrong" }).dateRange(),
    ).rejects.toThrow(/refused the API key/);
    await expect(
      umamiApi({ ...input(), url: "https://localhost/" }).dateRange(),
    ).rejects.toThrow(/private address/);
  });
});

describe("Plausible", () => {
  async function open(files: Record<string, string>) {
    const path = join(dir, `${Object.keys(files).length}-${Math.random()}.zip`);

    await writeFile(path, storedZip(files));

    return plausibleReader(path);
  }

  it("reads an export", async () => {
    const reader = await open(plausibleExport(3));
    const read = await readAll(reader);

    reader.close();

    expect(read.skipped).toBe(0);
    expect(read.of("")).toHaveLength(3);
    expect(read.of("utmCampaign", yesterday)[0]?.value).toBe("spring, 2026");
    expect(read.of("browserVersions", yesterday)[0]?.value).toBe("Chrome 120");
    expect(read.of("os", yesterday)[0]?.value).toBe("macOS");
    expect(read.of("events", yesterday).map((r) => r.value)).toEqual([
      "signup",
    ]);
    expect(read.of("outbound", yesterday)).toHaveLength(1);
  });

  it("skips bad rows and says which", async () => {
    const files = plausibleExport(2);
    const name = Object.keys(files).find((f) => f.includes("exit_pages"))!;

    files[name] +=
      '2026-02-30,"/a",1,1,1,1,1\n2026-01-01,"/a",-1,1,1,1,1\n2026-01-01,"/a"\n';

    const reader = await open(files);
    const read = await readAll(reader);

    reader.close();

    expect(read.skipped).toBe(3);
    expect(read.issues).toEqual([
      `${name}, line 4: date is not a day`,
      `${name}, line 5: visitors is not a whole number`,
      `${name}, line 6: wrong number of columns`,
    ]);
    expect(read.of("exit")).toHaveLength(2);
  });

  it.each([
    ["other files", { "readme.txt": "hi" }, /No imported_visitors file/],
    [
      "a path outside the zip",
      { "../../imported_visitors.csv": "date" },
      /not a readable zip/,
    ],
    [
      "the same table twice",
      {
        "imported_visitors_20260101_20260102.csv": "a",
        "imported_visitors_20260103_20260104.csv": "a",
      },
      /two files with visitors/,
    ],
    [
      "too many files",
      Object.fromEntries(
        Array.from({ length: 1001 }, (_, i) => [`${i}.csv`, ""]),
      ),
      /more than 1000 files/,
    ],
  ])("refuses a zip with %s", async (_, files, message) => {
    await expect(open(files as Record<string, string>)).rejects.toThrow(
      message,
    );
  });

  it("refuses a file that claims to be small and unpacks to more", async () => {
    const zip = storedZip(plausibleExport(2));
    const directory = zip.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));

    // The size in the central directory, which is the one that gets checked.
    zip.writeUInt32LE(10, directory + 24);

    const path = join(dir, "bomb.zip");

    await writeFile(path, zip);

    await expect(
      plausibleReader(path).then(async (reader) => {
        try {
          await readAll(reader);
        } finally {
          reader.close();
        }
      }),
    ).rejects.toThrow(/not a readable zip|damaged/);
  });

  it("refuses a table without its columns", async () => {
    const reader = await open({ "imported_visitors.csv": "date,visitors\n" });

    await expect(readAll(reader)).rejects.toThrow(
      /no column pageviews, bounces, visits, visit_duration/,
    );
    reader.close();
  });
});
