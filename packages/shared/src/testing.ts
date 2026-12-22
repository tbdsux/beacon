// A fake Google (OAuth, Analytics, Search Console) and a fake Umami, for tests and for trying the
// whole flow by hand: `pnpm --filter @beacon/scripts fake-sources`. Dashboard and worker talk to it
// when IMPORT_TEST_SERVER names it; production ignores that variable (see google.ts).
import { createHash, randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { crc32 } from "node:zlib";
import { GOOGLE_SCOPES } from "./google";

export const FAKE_CLIENT = {
  clientId: "123-fake.apps.googleusercontent.com",
  clientSecret: "fake-client-secret",
};
export const FAKE_UMAMI_KEY = "fake-umami-key";
export const FAKE_UMAMI_WEBSITE = "11111111-1111-4111-8111-111111111111";
export const FAKE_PROPERTY = "properties/123456789";
export const FAKE_SITES = ["https://example.com/", "sc-domain:example.com"];

const DAY_MS = 86_400_000;
const day = (offset: number) =>
  new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];

  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY_MS) {
    days.push(new Date(at).toISOString().slice(0, 10));
  }

  return days;
}

/** What a test can change while the server runs. */
export interface FakeState {
  /** The next N data requests are refused for quota. */
  quotaErrors: number;
  /** Seconds the quota answers ask to wait. */
  retryAfter: number;
  /** Lifetime of new access tokens. */
  accessTokenSeconds: number;
  /** First day with data in Analytics and Umami. */
  firstDay: string;
  /** Refresh tokens that work; a revocation empties it, like Google's per-account grants. */
  refreshTokens: Map<string, string>;
  /** Method and path of every request, for assertions. Never holds tokens. */
  requests: string[];
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks).toString("utf8");
}

const visitorsOn = (date: string) => 40 + (Number(date.slice(-2)) % 7) * 5;

// Each value gets a share of the day's visitors.
const GA4_VALUES: Record<string, [string, number][]> = {
  pagePath: [
    ["/", 0.6],
    ["/pricing", 0.3],
    ["/blog/hello", 0.2],
  ],
  landingPage: [
    ["/", 0.7],
    ["/blog/hello", 0.3],
  ],
  pageTitle: [
    ["Home", 0.6],
    ["Pricing", 0.3],
  ],
  hostName: [["example.com", 1]],
  sessionDefaultChannelGroup: [
    ["Organic Search", 0.5],
    ["Direct", 0.3],
    ["Referral", 0.2],
  ],
  pageReferrer: [["https://news.ycombinator.com/item?id=1", 0.2]],
  sessionManualSource: [["(not set)", 1]],
  sessionManualMedium: [["(not set)", 1]],
  sessionManualCampaignName: [["spring", 0.1]],
  countryId: [
    ["US", 0.6],
    ["DE", 0.3],
    ["(not set)", 0.1],
  ],
  region: [["California", 0.3]],
  city: [["Berlin", 0.2]],
  languageCode: [
    ["en-us", 0.6],
    ["de-de", 0.3],
  ],
  browser: [
    ["Chrome", 0.7],
    ["Safari", 0.3],
  ],
  operatingSystem: [
    ["Windows", 0.5],
    ["iOS", 0.3],
    ["Macintosh", 0.2],
  ],
  operatingSystemVersion: [["17.2", 0.3]],
  deviceCategory: [
    ["desktop", 0.7],
    ["mobile", 0.3],
  ],
  screenResolution: [["1920x1080", 0.4]],
  eventName: [["signup", 0.1]],
  linkUrl: [["https://partner.example/", 0.05]],
};

function ga4Report(state: FakeState, raw: string) {
  const body = JSON.parse(raw) as {
    dateRanges: [{ startDate: string; endDate: string }];
    dimensions: { name: string }[];
    metrics: { name: string }[];
    limit: number;
    offset: number;
  };
  const [{ startDate, endDate }] = body.dateRanges;
  const names = body.dimensions.slice(1).map((d) => d.name);
  const values = names.length
    ? (GA4_VALUES[names[0]!] ?? []).map(
        ([v, share]) =>
          [
            [v, ...names.slice(1).map((n) => GA4_VALUES[n]?.[0]?.[0] ?? "")],
            share,
          ] as const,
      )
    : ([[[], 1]] as const);
  const rows = daysBetween(startDate, endDate)
    .filter((date) => date >= state.firstDay && date < day(0))
    .flatMap((date) =>
      values.map(([dimensions, share]) => {
        const visitors = Math.ceil(visitorsOn(date) * share);
        const metrics: Record<string, number> = {
          totalUsers: visitors,
          screenPageViews: visitors * 3,
          sessions: visitors + 5,
          engagedSessions: visitors - 5,
          averageSessionDuration: 61.5,
          eventCount: visitors * 2,
        };

        return {
          dimensionValues: [date.replaceAll("-", ""), ...dimensions].map(
            (value) => ({ value }),
          ),
          metricValues: body.metrics.map((m) => ({
            value: String(metrics[m.name] ?? 0),
          })),
        };
      }),
    );

  return {
    rows: rows.slice(body.offset, body.offset + body.limit),
    rowCount: rows.length,
    metadata: { timeZone: "UTC", currencyCode: "USD" },
    kind: "analyticsData#runReport",
  };
}

const SEARCH_ROWS = [
  { query: "beacon analytics", page: "https://example.com/", clicks: 12 },
  { query: "beacon analytics", page: "https://example.com/docs", clicks: 3 },
  { query: "cookieless analytics", page: "https://example.com/", clicks: 7 },
  {
    query: "self hosted analytics",
    page: "https://example.com/pricing",
    clicks: 4,
  },
];
/** Clicks of queries Google does not name. */
const WITHHELD = 6;

function searchReport(raw: string) {
  const body = JSON.parse(raw) as {
    startDate: string;
    endDate: string;
    dimensions: ("date" | "query" | "page")[];
    rowLimit: number;
    startRow: number;
  };
  const wantsQuery = body.dimensions.includes("query");
  const groups = new Map<
    string,
    { keys: string[]; clicks: number; impressions: number; weighted: number }
  >();

  // Google is two days behind.
  for (const date of daysBetween(body.startDate, body.endDate).filter(
    (d) => d <= day(-2) && d >= day(-480),
  )) {
    const rows = [
      ...SEARCH_ROWS,
      ...(wantsQuery
        ? []
        : [
            {
              query: "",
              page: "https://example.com/",
              clicks: WITHHELD,
            },
          ]),
    ];

    for (const [i, row] of rows.entries()) {
      const keys = body.dimensions.map((d) => (d === "date" ? date : row[d]));
      const key = JSON.stringify(keys);
      const group = groups.get(key) ?? {
        keys,
        clicks: 0,
        impressions: 0,
        weighted: 0,
      };
      const impressions = row.clicks * 20;

      group.clicks += row.clicks;
      group.impressions += impressions;
      group.weighted += (i + 2) * impressions;
      groups.set(key, group);
    }
  }

  const rows = [...groups.values()]
    .map(({ weighted, ...g }) => ({
      ...g,
      ctr: g.clicks / g.impressions,
      position: weighted / g.impressions,
    }))
    .toSorted((a, b) => b.clicks - a.clicks)
    .slice(body.startRow, body.startRow + body.rowLimit);

  return { ...(rows.length > 0 && { rows }), responseAggregationType: "auto" };
}

const UMAMI_VALUES: Record<string, [string, number][]> = {
  path: [
    ["/", 0.6],
    ["/pricing", 0.4],
  ],
  entry: [["/", 0.8]],
  exit: [["/pricing", 0.5]],
  title: [["Home", 0.6]],
  hostname: [["example.com", 1]],
  channel: [
    ["organicSearch", 0.4],
    ["direct", 0.4],
  ],
  referrer: [["google.com", 0.4]],
  country: [
    ["US", 0.5],
    ["FR", 0.3],
  ],
  city: [["Paris", 0.2]],
  language: [["en-US", 0.7]],
  browser: [
    ["chrome", 0.7],
    ["ios", 0.3],
  ],
  os: [["Mac OS", 0.6]],
  device: [
    ["laptop", 0.7],
    ["mobile", 0.3],
  ],
  screen: [["1440x900", 0.4]],
  event: [["signup", 0.1]],
};

function umami(state: FakeState, path: string, params: URLSearchParams) {
  if (path === "daterange") {
    return {
      startDate: `${state.firstDay}T10:00:00.000Z`,
      endDate: new Date().toISOString(),
    };
  }

  const date = new Date(Number(params.get("startAt")))
    .toISOString()
    .slice(0, 10);
  const visitors =
    date >= state.firstDay && date < day(0) ? visitorsOn(date) : 0;

  if (path === "stats") {
    // Strings, as a Postgres-backed Umami sends them.
    return {
      pageviews: String(visitors * 2),
      visitors: String(visitors),
      visits: String(visitors + 2),
      bounces: String(Math.floor(visitors / 2)),
      totaltime: String(visitors * 30),
    };
  }

  return visitors === 0 || Number(params.get("offset")) > 0
    ? []
    : (UMAMI_VALUES[params.get("type") ?? ""] ?? []).map(([name, share]) => ({
        name,
        pageviews: Math.ceil(visitors * share * 2),
        visitors: Math.ceil(visitors * share),
        visits: Math.ceil(visitors * share),
        bounces: 0,
        totaltime: 0,
      }));
}

interface Grant {
  redirectUri: string;
  challenge: string;
  scope: string;
}

/** Starts the fake on 127.0.0.1; port 0 picks a free one. */
export async function startFakeSources(port = 0) {
  const state: FakeState = {
    quotaErrors: 0,
    retryAfter: 1,
    accessTokenSeconds: 3600,
    firstDay: day(-100),
    refreshTokens: new Map(),
    requests: [],
  };
  const codes = new Map<string, Grant>();
  const accessTokens = new Map<
    string,
    { refresh: string; expiresAt: number }
  >();

  const newAccessToken = (refresh: string) => {
    const token = `fake-access-${randomUUID()}`;

    accessTokens.set(token, {
      refresh,
      expiresAt: Date.now() + state.accessTokenSeconds * 1000,
    });

    return { access_token: token, expires_in: state.accessTokenSeconds };
  };

  /** The consent page: two links instead of a sign-in. */
  function authorize(res: ServerResponse, params: URLSearchParams) {
    const redirectUri = params.get("redirect_uri") ?? "";
    const problem =
      params.get("client_id") !== FAKE_CLIENT.clientId
        ? "unknown client_id"
        : params.get("response_type") !== "code" ||
            params.get("code_challenge_method") !== "S256" ||
            params.get("access_type") !== "offline" ||
            params.get("prompt") !== "consent"
          ? "missing parameter"
          : !Object.values(GOOGLE_SCOPES).includes(params.get("scope") ?? "")
            ? "not one read-only scope"
            : null;

    if (problem) {
      return json(res, 400, { error: problem });
    }

    const code = randomUUID();
    const answer = (result: Record<string, string>) =>
      `${redirectUri}?${new URLSearchParams({ state: params.get("state") ?? "", ...result }).toString()}`.replaceAll(
        "&",
        "&amp;",
      );

    codes.set(code, {
      redirectUri,
      challenge: params.get("code_challenge") ?? "",
      scope: params.get("scope") ?? "",
    });
    res.writeHead(200, { "content-type": "text/html" });
    res.end(
      `<!doctype html><title>Fake Google</title><h1>Fake Google</h1>
       <p>Beacon asks for ${params.get("scope")}</p>
       <p><a id="allow" href="${answer({ code })}">Allow</a>
       <a id="deny" href="${answer({ error: "access_denied" })}">Deny</a></p>`,
    );
  }

  function token(res: ServerResponse, params: URLSearchParams) {
    if (
      params.get("client_id") !== FAKE_CLIENT.clientId ||
      params.get("client_secret") !== FAKE_CLIENT.clientSecret
    ) {
      return json(res, 401, { error: "invalid_client" });
    }

    if (params.get("grant_type") === "refresh_token") {
      const refresh = params.get("refresh_token") ?? "";
      const scope = state.refreshTokens.get(refresh);

      return scope === undefined
        ? json(res, 400, { error: "invalid_grant" })
        : json(res, 200, { ...newAccessToken(refresh), scope });
    }

    const code = params.get("code") ?? "";
    const grant = codes.get(code);
    const challenge = createHash("sha256")
      .update(params.get("code_verifier") ?? "")
      .digest("base64url");

    codes.delete(code);

    if (
      !grant ||
      grant.challenge !== challenge ||
      grant.redirectUri !== params.get("redirect_uri")
    ) {
      return json(res, 400, { error: "invalid_grant" });
    }

    const refresh = `fake-refresh-${randomUUID()}`;

    state.refreshTokens.set(refresh, grant.scope);

    return json(res, 200, {
      ...newAccessToken(refresh),
      refresh_token: refresh,
      scope: grant.scope,
      token_type: "Bearer",
    });
  }

  function googleApi(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    body: string,
  ) {
    const access = accessTokens.get(
      (req.headers.authorization ?? "").replace("Bearer ", ""),
    );

    if (
      !access ||
      access.expiresAt < Date.now() ||
      !state.refreshTokens.has(access.refresh)
    ) {
      return json(res, 401, {
        error: { code: 401, message: "Invalid Credentials", errors: [] },
      });
    }

    if (req.method === "POST" && state.quotaErrors > 0) {
      state.quotaErrors--;
      res.setHeader("retry-after", state.retryAfter);

      return json(res, 429, {
        error: {
          code: 429,
          message: "Exhausted property tokens per hour.",
          status: "RESOURCE_EXHAUSTED",
        },
      });
    }

    if (path === "analyticsAdmin/accountSummaries") {
      return json(res, 200, {
        accountSummaries: [
          {
            displayName: "Fake account",
            propertySummaries: [
              { property: FAKE_PROPERTY, displayName: "example.com (GA4)" },
            ],
          },
        ],
      });
    }

    if (path === `analyticsAdmin/${FAKE_PROPERTY}`) {
      return json(res, 200, {
        name: FAKE_PROPERTY,
        displayName: "example.com (GA4)",
        timeZone: "UTC",
        createTime: `${state.firstDay}T00:00:00Z`,
      });
    }

    if (path === `analyticsData/${FAKE_PROPERTY}:runReport`) {
      return json(res, 200, ga4Report(state, body));
    }

    if (path === "searchConsole/sites") {
      return json(res, 200, {
        siteEntry: [
          ...FAKE_SITES.map((siteUrl) => ({
            siteUrl,
            permissionLevel: "siteFullUser",
          })),
          {
            siteUrl: "https://unverified.example/",
            permissionLevel: "siteUnverifiedUser",
          },
        ],
      });
    }

    const site = /^searchConsole\/sites\/(.+)\/searchAnalytics\/query$/.exec(
      path,
    )?.[1];

    return site && FAKE_SITES.includes(decodeURIComponent(site))
      ? json(res, 200, searchReport(body))
      : json(res, 403, {
          error: { code: 403, message: "No access to this property" },
        });
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://fake");
    const body = req.method === "POST" ? await readBody(req) : "";
    const google = url.pathname.replace(/^\/google\//, "");
    const umamiPath = new RegExp(
      `^/umami/api/websites/${FAKE_UMAMI_WEBSITE}/(.+)$`,
    ).exec(url.pathname)?.[1];

    state.requests.push(`${req.method} ${url.pathname}`);

    if (umamiPath) {
      return req.headers.authorization === `Bearer ${FAKE_UMAMI_KEY}`
        ? json(res, 200, umami(state, umamiPath, url.searchParams))
        : json(res, 401, { error: "unauthorized" });
    }

    switch (google) {
      case "auth":
        return authorize(res, url.searchParams);
      case "token":
        return token(res, new URLSearchParams(body));
      case "revoke": {
        const known = state.refreshTokens.has(
          new URLSearchParams(body).get("token") ?? "",
        );

        if (known) {
          state.refreshTokens.clear();
        }

        return json(res, known ? 200 : 400, known ? {} : { error: "invalid" });
      }

      case "/control":
        // For trying things by hand: curl -d '{"quotaErrors":3}' …/control
        Object.assign(state, JSON.parse(body));

        if (body.includes('"revoke"')) {
          state.refreshTokens.clear();
        }

        return json(res, 200, { ok: true });
      default:
        return url.pathname.startsWith("/google/")
          ? googleApi(req, res, google, body)
          : json(res, 404, { error: "not found" });
    }
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      json(res, 500, { error: String(error) });
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(port, "127.0.0.1", resolve);
  });

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    state,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/**
 * A zip as Plausible writes it: entries stored uncompressed, with sizes and checksums in data
 * descriptors after the contents.
 */
export function storedZip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;

  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(text);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    const descriptor = Buffer.alloc(16);
    const central = Buffer.alloc(46);

    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0808, 6);
    local.writeUInt16LE(nameBytes.length, 26);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc, 4);
    descriptor.writeUInt32LE(data.length, 8);
    descriptor.writeUInt32LE(data.length, 12);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0808, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, data, descriptor);
    directory.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length + 16;
  }

  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  const count = Object.keys(files).length;

  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...parts, directoryBytes, end]);
}

const csv = (header: string, rows: (string | number)[][]) =>
  `${[header, ...rows.map((r) => r.join(","))].join("\n")}\n`;

/** The files of a Plausible export with `days` days up to yesterday, columns as in its exports.ex. */
export function plausibleExport(days = 60): Record<string, string> {
  const dates = daysBetween(day(-days), day(-1));
  const suffix = `${day(-days)}_${day(-1)}`.replaceAll("-", "");
  const each = (
    rows: (date: string, visitors: number) => (string | number)[][],
  ) => dates.flatMap((date) => rows(date, visitorsOn(date)));
  const tables: Record<string, string> = {
    visitors: csv(
      '"date","visitors","pageviews","bounces","visits","visit_duration"',
      each((d, v) => [[d, v, v * 2, Math.floor(v / 2), v + 1, v * 40]]),
    ),
    sources: csv(
      '"date","source","referrer","utm_source","utm_medium","utm_campaign","utm_content","utm_term","pageviews","visitors","visits","visit_duration","bounces"',
      each((d, v) => [
        [d, '""', '""', '""', '""', '""', '""', '""', v, v, v, 10, 0],
        [
          d,
          '"Google"',
          '"google.com"',
          '"news"',
          '"email"',
          '"spring, 2026"',
          '""',
          '""',
          9,
          5,
          5,
          10,
          0,
        ],
      ]),
    ),
    pages: csv(
      '"date","hostname","page","visits","visitors","pageviews","total_scroll_depth","total_scroll_depth_visits"',
      each((d, v) => [
        [d, '"example.com"', '"/"', v, v, v + 10, 100, 2],
        [d, '"example.com"', '"/pricing"', 8, 8, v - 10, 100, 2],
      ]),
    ),
    entry_pages: csv(
      '"date","entry_page","visitors","entrances","visit_duration","bounces","pageviews"',
      each((d, v) => [[d, '"/"', v, v + 1, 10, 0, v]]),
    ),
    exit_pages: csv(
      '"date","exit_page","visitors","visit_duration","exits","bounces","pageviews"',
      each((d, v) => [[d, '"/pricing"', 8, 10, 8, 0, v]]),
    ),
    custom_events: csv(
      '"date","name","link_url","path","visitors","events"',
      each((d) => [
        [d, '"signup"', '""', '""', 3, 4],
        [d, '"Outbound Link: Click"', '"https://partner.example/"', '""', 2, 2],
      ]),
    ),
    locations: csv(
      '"date","country","region","city","visitors","visits","visit_duration","bounces","pageviews"',
      each((d, v) => [
        [d, '"DE"', '"DE-BE"', 2950159, v - 9, v, 10, 0, v],
        [d, '"US"', '"US-CA"', 5391959, 9, 9, 10, 0, 9],
      ]),
    ),
    devices: csv(
      '"date","device","visitors","visits","visit_duration","bounces","pageviews"',
      each((d, v) => [[d, '"Desktop"', v, v, 10, 0, v]]),
    ),
    browsers: csv(
      '"date","browser","browser_version","visitors","visits","visit_duration","bounces","pageviews"',
      each((d, v) => [[d, '"Chrome"', '"120.0"', v, v, 10, 0, v]]),
    ),
    operating_systems: csv(
      '"date","operating_system","operating_system_version","visitors","visits","visit_duration","bounces","pageviews"',
      each((d, v) => [[d, '"Mac"', '"10.15"', v, v, 10, 0, v]]),
    ),
    custom_props: csv(
      '"date","property","value","visitors","events","link_url","path"',
      [],
    ),
  };

  return Object.fromEntries(
    Object.entries(tables).map(([name, text]) => [
      `imported_${name}_${suffix}.csv`,
      text,
    ]),
  );
}
