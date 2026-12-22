// Synthetic traffic + Web Vitals for local development. Inserts straight into ClickHouse so
// events can be backdated. Usage: pnpm --filter @beacon/scripts seed [--days 30] [--visitors 1500] [--website <uuid>]
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { createClickhouse } from "@beacon/db-clickhouse";
import { createDb, websites } from "@beacon/db-postgres";
import { EventType } from "@beacon/shared";

const { values: args } = parseArgs({
  // pnpm forwards a literal "--" separator.
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    days: { type: "string", default: "30" },
    visitors: { type: "string", default: "1500" },
    website: { type: "string" },
  },
});

const env = (key: string, fallback: string) => process.env[key] ?? fallback;
const pick = <T>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)] as T;
const weighted = <T>(items: readonly [T, number][]): T => {
  let roll = Math.random() * items.reduce((sum, [, w]) => sum + w, 0);

  for (const [item, weight] of items) {
    roll -= weight;

    if (roll <= 0) {
      return item;
    }
  }

  return items[0]![0];
};

const hex = (bytes: number) => randomBytes(bytes).toString("hex");

const PAGES = [
  "/",
  "/pricing",
  "/blog",
  "/blog/launch-week",
  "/blog/clickhouse-tips",
  "/docs",
  "/docs/install",
  "/about",
  "/changelog",
];
// Where people go next, so the Journeys tab has paths worth reading.
const NEXT: Record<string, [string, number][]> = {
  "/": [
    ["/pricing", 35],
    ["/docs", 25],
    ["/blog", 20],
    ["/changelog", 12],
    ["/about", 8],
  ],
  "/pricing": [
    ["/docs", 40],
    ["/", 35],
    ["/about", 25],
  ],
  "/blog": [
    ["/blog/launch-week", 50],
    ["/blog/clickhouse-tips", 40],
    ["/", 10],
  ],
  "/docs": [
    ["/docs/install", 70],
    ["/pricing", 20],
    ["/", 10],
  ],
  "/docs/install": [
    ["/docs", 60],
    ["/pricing", 40],
  ],
};
const REFERRERS: [string, number][] = [
  ["", 40],
  ["google.com", 25],
  ["news.ycombinator.com", 10],
  ["twitter.com", 8],
  ["github.com", 7],
  ["reddit.com", 5],
  ["duckduckgo.com", 5],
];
const BROWSERS: [[string, string], number][] = [
  [["Chrome", "Windows"], 35],
  [["Safari", "iOS"], 20],
  [["Chrome", "Android"], 15],
  [["Safari", "macOS"], 12],
  [["Firefox", "Linux"], 8],
  [["Edge", "Windows"], 10],
];
const COUNTRIES: [[string, string, string], number][] = [
  [["US", "California", "San Francisco"], 30],
  [["DE", "Berlin", "Berlin"], 12],
  [["GB", "England", "London"], 12],
  [["PH", "Metro Manila", "Manila"], 10],
  [["IN", "Karnataka", "Bengaluru"], 10],
  [["JP", "Tokyo", "Tokyo"], 8],
  [["BR", "São Paulo", "São Paulo"], 8],
  [["", "", ""], 10],
];
const VITAL_RANGES: Record<string, [number, number, number, number]> = {
  LCP: [800, 5000, 2500, 4000],
  INP: [40, 600, 200, 500],
  CLS: [0, 0.4, 0.1, 0.25],
  TTFB: [100, 2200, 800, 1800],
};

const { db, pool } = createDb(
  env("POSTGRES_URL", "postgres://beacon:beacon@localhost:5432/beacon"),
  1,
);
let site: { id: string; domain: string } | undefined;

try {
  site = args.website
    ? { id: args.website, domain: "example.com" }
    : (
        await db
          .select({ id: websites.id, domain: websites.domain })
          .from(websites)
          .limit(1)
      )[0];
} finally {
  await pool.end();
}

if (!site) {
  throw new Error(
    "No website found. Create one in the dashboard or pass --website <uuid>.",
  );
}

const days = Number(args.days);
const visitorCount = Number(args.visitors);
const events: Record<string, unknown>[] = [];
const vitals: Record<string, unknown>[] = [];
const now = Date.now();
const fmt = (ms: number) =>
  new Date(ms).toISOString().replace("T", " ").replace("Z", "");

type Row = Record<string, unknown>;

/** Diurnal pattern: more traffic during the afternoon (UTC). */
function randomVisitStart(day = Math.floor(Math.random() * days)): number {
  const hour = Math.min(
    23,
    Math.max(
      0,
      Math.round(
        14 + (Math.random() + Math.random() + Math.random() - 1.5) * 8,
      ),
    ),
  );
  const at =
    now -
    day * 86_400_000 -
    ((new Date(now).getUTCHours() - hour + 24) % 24) * 3_600_000 -
    Math.random() * 3_600_000;

  return Math.min(at, now - Math.random() * 60_000);
}

function vitalRows(base: Row, path: string, at: number): Row[] {
  const loadId = crypto.randomUUID();

  return Object.entries(VITAL_RANGES).map(
    ([metric, [min, max, good, poor]]) => {
      const value = min + Math.random() ** 2 * (max - min);
      const rating =
        value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";

      return {
        website_id: base.website_id,
        page_load_id: loadId,
        created_at: fmt(at),
        url_path: path,
        metric_name: metric,
        metric_value: value,
        rating,
        device_type: base.device_type,
        browser: base.browser,
        country: base.country,
      };
    },
  );
}

/** Pageviews plus the occasional custom, download and outbound event for one page. */
function pageRows(
  base: Row,
  path: string,
  at: number,
  referrer: string,
): Row[] {
  const out: Row[] = [
    {
      ...base,
      created_at: fmt(at),
      event_type: EventType.Pageview,
      event_name: "",
      event_props: {},
      url_path: path,
      page_title: path,
      referrer_domain: referrer,
      referrer_path: referrer ? "/" : "",
    },
  ];
  const extra = (
    offset: number,
    type: number,
    name: string,
    props: Record<string, string>,
  ) =>
    out.push({
      ...base,
      created_at: fmt(at + offset),
      event_type: type,
      event_name: name,
      event_props: props,
      url_path: path,
    });

  if (path === "/pricing" && Math.random() < 0.3) {
    extra(5_000, EventType.Custom, "signup_clicked", {
      plan: pick(["free", "pro", "team"]),
    });
  }

  if (path.startsWith("/docs") && Math.random() < 0.1) {
    extra(8_000, EventType.FileDownload, "download", {
      url: `https://${site!.domain}/files/beacon-guide.pdf`,
    });
  }

  if (Math.random() < 0.05) {
    extra(9_000, EventType.OutboundClick, "outbound", {
      url: pick(["https://github.com/beacon", "https://clickhouse.com/docs"]),
    });
  }

  return out;
}

/** `user` signs in after the first page, like a site calling identify() once it has loaded. */
function visitRows(profile: Row, user?: string, daysAgo?: number): void {
  const base: Row = { ...profile, visit_id: hex(16) };
  const referrer = weighted(REFERRERS);
  const pageviews = weighted([
    [1, 45],
    [2, 25],
    [3, 15],
    [5, 10],
    [8, 5],
  ] as [number, number][]);
  let at = randomVisitStart(daysAgo);
  let path = Math.random() < 0.4 ? "/" : pick(PAGES);

  if (Math.random() < 0.15) {
    Object.assign(base, {
      utm_source: pick(["newsletter", "twitter", "producthunt"]),
      utm_medium: pick(["email", "social"]),
      utm_campaign: pick(["launch", "black-friday"]),
    });
  }

  for (let p = 0; p < pageviews; p++) {
    if (p > 0) {
      path = weighted(
        NEXT[path] ?? [
          ["/", 60],
          ["/blog", 40],
        ],
      );
    }

    events.push(...pageRows(base, path, at, p === 0 ? referrer : ""));

    if (Math.random() < 0.3) {
      vitals.push(...vitalRows(base, path, at));
    }

    if (p === 0 && user) {
      base.distinct_id = user;
      events.push({
        ...base,
        created_at: fmt(at + 500),
        event_type: EventType.Identify,
        event_name: "identify",
        event_props: {},
        url_path: path,
      });
    }

    at += 20_000 + Math.random() * 120_000;
  }
}

/** A signed-in user who comes back less and less often, for the Retention tab. */
function userRows(profile: Row): void {
  const user = `user_${hex(6)}`;
  const signup = Math.floor(Math.random() * days);

  visitRows(profile, user, signup);

  for (let day = signup - 1; day >= 0; day--) {
    if (Math.random() < 0.3 / (1 + (signup - day) / 5)) {
      visitRows(profile, user, day);
    }
  }
}

for (let v = 0; v < visitorCount; v++) {
  const [browser, os] = weighted(BROWSERS);
  const device = os === "iOS" || os === "Android" ? "mobile" : "desktop";
  const [country, region, city] = weighted(COUNTRIES);
  const profile: Row = {
    website_id: site.id,
    visitor_id: hex(16),
    hostname: site.domain,
    browser,
    browser_version: "120",
    os,
    os_version: "",
    device_type: device,
    screen: device === "mobile" ? "390x844" : "1920x1080",
    language: pick(["en-US", "en-GB", "de-DE", "ja-JP"]),
    country,
    region,
    city,
  };

  // One in five is a signed-in user.
  if (Math.random() < 0.2) {
    userRows(profile);

    continue;
  }

  const visits = weighted([
    [1, 70],
    [2, 20],
    [3, 10],
  ] as [number, number][]);

  for (let s = 0; s < visits; s++) {
    visitRows(profile);
  }
}

const ch = createClickhouse({
  url: env("CLICKHOUSE_URL", "http://localhost:8123"),
  username: env("CLICKHOUSE_USER", "beacon"),
  password: env("CLICKHOUSE_PASSWORD", "beacon"),
});

try {
  for (const [table, rows] of [
    ["analytics.events", events],
    ["analytics.web_vitals", vitals],
  ] as const) {
    for (let i = 0; i < rows.length; i += 10_000) {
      await ch.insert({
        table,
        values: rows.slice(i, i + 10_000),
        format: "JSONEachRow",
      });
    }
  }
} finally {
  await ch.close();
}

console.log(
  `Seeded ${events.length} events and ${vitals.length} web vitals for website ${site.id}`,
);
