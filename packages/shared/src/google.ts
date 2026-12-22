// Google OAuth, Analytics (GA4) and Search Console over plain fetch. Server-only: it handles the
// client secret and tokens, which never go into an error message or a log line.
import { z } from "zod";
import type { GoogleService } from "./index";

/** Read-only scopes, one per use, so a connection never holds more than its feature needs. */
export const GOOGLE_SCOPES: Record<GoogleService, string> = {
  analytics: "https://www.googleapis.com/auth/analytics.readonly",
  search_console: "https://www.googleapis.com/auth/webmasters.readonly",
};

const URLS = {
  auth: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  revoke: "https://oauth2.googleapis.com/revoke",
  analyticsAdmin: "https://analyticsadmin.googleapis.com/v1beta",
  analyticsData: "https://analyticsdata.googleapis.com/v1beta",
  searchConsole: "https://www.googleapis.com/webmasters/v3",
};

/** The instance's OAuth client. */
export interface GoogleApp {
  clientId: string;
  clientSecret: string;
  /** See importTestServer. */
  testServer?: string | undefined;
}

/**
 * Origin of the fake Google and Umami in packages/shared/src/testing.ts, for tests and local checks.
 * Production ignores it: tokens must only ever go to Google.
 */
export const importTestServer = (): string | undefined =>
  process.env.NODE_ENV === "production"
    ? undefined
    : process.env.IMPORT_TEST_SERVER || undefined;

const urlOf = (app: Pick<GoogleApp, "testServer">, name: keyof typeof URLS) =>
  app.testServer ? `${app.testServer}/google/${name}` : URLS[name];

/**
 * - `reconnect`: the refresh token no longer works; a person has to connect again.
 * - `quota`: out of quota; try again after `retryAfterMs`.
 * - `rejected`: the same request will fail again (missing access, API not enabled, bad request).
 * - `temporary`: Google or the network failed; worth retrying.
 */
export type GoogleErrorKind = "reconnect" | "quota" | "rejected" | "temporary";

export class GoogleError extends Error {
  override name = "GoogleError";

  constructor(
    readonly kind: GoogleErrorKind,
    message: string,
    readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}

// Search Console asks to wait 15 minutes after a load quota error; GA4's hourly quota refills in an hour.
const QUOTA_WAIT_MS = 15 * 60_000;
const QUOTA_REASONS = new Set([
  "quotaExceeded",
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "dailyLimitExceeded",
  "limitExceeded",
]);

const apiErrorSchema = z.object({
  error: z.object({
    message: z.string().default(""),
    errors: z.array(z.object({ reason: z.string().optional() })).default([]),
  }),
});

const oauthErrorSchema = z.object({ error: z.string() });

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  } catch (error) {
    throw new GoogleError(
      "temporary",
      `Google did not answer (${error instanceof Error ? error.name : "network error"})`,
    );
  }
}

async function parse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  const result = schema.safeParse(body);

  if (!result.success) {
    // Not the Zod error: it can quote the payload.
    throw new GoogleError("temporary", "Google sent an unexpected answer");
  }

  return result.data;
}

/** Turns a failed API answer into a GoogleError. Google's own message is kept: it names the fix. */
async function apiError(response: Response): Promise<GoogleError> {
  const body: unknown = await response.json().catch(() => null);
  const error = apiErrorSchema.safeParse(body).data?.error;
  const message = error?.message.slice(0, 500) ?? "";

  if (
    response.status === 429 ||
    (response.status === 403 &&
      error?.errors.some((e) => QUOTA_REASONS.has(e.reason ?? "")))
  ) {
    const seconds = Number(response.headers.get("retry-after"));

    return new GoogleError(
      "quota",
      "Google's quota is used up",
      seconds > 0 ? seconds * 1000 : QUOTA_WAIT_MS,
    );
  }

  return response.status >= 500 || response.status === 408
    ? new GoogleError("temporary", `Google answered ${response.status}`)
    : new GoogleError(
        "rejected",
        message || `Google answered ${response.status}`,
      );
}

/** Where to send the browser. `prompt=consent` makes Google hand out a refresh token every time. */
export function googleAuthUrl(
  app: GoogleApp,
  input: {
    service: GoogleService;
    redirectUri: string;
    state: string;
    codeChallenge: string;
  },
): string {
  const url = new URL(urlOf(app, "auth"));

  url.search = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES[input.service],
    access_type: "offline",
    prompt: "consent",
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
  }).toString();

  return url.toString();
}

async function tokenRequest<T>(
  app: GoogleApp,
  params: Record<string, string>,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await request(urlOf(app, "token"), {
    method: "POST",
    body: new URLSearchParams({
      client_id: app.clientId,
      client_secret: app.clientSecret,
      ...params,
    }),
  });

  if (response.ok) {
    return parse(response, schema);
  }

  const body: unknown = await response.json().catch(() => null);
  const code = oauthErrorSchema.safeParse(body).data?.error;

  if (code === "invalid_grant") {
    throw new GoogleError(
      "reconnect",
      "Google access was revoked or has expired",
    );
  }

  if (code === "invalid_client" || code === "unauthorized_client") {
    throw new GoogleError(
      "rejected",
      "Google refused the client ID or secret saved in Settings",
    );
  }

  throw response.status === 429
    ? new GoogleError("quota", "Google's quota is used up", QUOTA_WAIT_MS)
    : new GoogleError(
        response.status >= 500 ? "temporary" : "rejected",
        `Google answered ${response.status}`,
      );
}

/** Finishes the sign-in. Throws `rejected` when the person left the scope unticked. */
export async function exchangeGoogleCode(
  app: GoogleApp,
  input: {
    service: GoogleService;
    code: string;
    codeVerifier: string;
    redirectUri: string;
  },
): Promise<string> {
  const token = await tokenRequest(
    app,
    {
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    },
    z.object({ refresh_token: z.string().min(1), scope: z.string() }),
  );

  if (!token.scope.split(" ").includes(GOOGLE_SCOPES[input.service])) {
    throw new GoogleError("rejected", "Access was not granted");
  }

  return token.refresh_token;
}

/**
 * Revokes the grant at Google. A token that is already dead counts as revoked. Google drops every
 * scope the account gave this OAuth client, so its other connections stop working too.
 */
export async function revokeGoogleToken(refreshToken: string): Promise<void> {
  const url = urlOf({ testServer: importTestServer() }, "revoke");
  const response = await request(url, {
    method: "POST",
    body: new URLSearchParams({ token: refreshToken }),
  });

  if (!response.ok && response.status !== 400) {
    throw new GoogleError("temporary", `Google answered ${response.status}`);
  }
}

// Renew a little early, so a token never runs out on the way.
const EXPIRY_MARGIN_MS = 60_000;

/** Calls Google's APIs for one connection. Access tokens live in memory only. */
export function createGoogleApi(app: GoogleApp, refreshToken: string) {
  let access: { token: string; expiresAt: number } | undefined;

  async function accessToken(): Promise<string> {
    if (!access || access.expiresAt < Date.now()) {
      const token = await tokenRequest(
        app,
        { grant_type: "refresh_token", refresh_token: refreshToken },
        z.object({ access_token: z.string().min(1), expires_in: z.number() }),
      );

      access = {
        token: token.access_token,
        expiresAt: Date.now() + token.expires_in * 1000 - EXPIRY_MARGIN_MS,
      };
    }

    return access.token;
  }

  async function call<T>(
    url: string,
    schema: z.ZodType<T>,
    body?: unknown,
    renewed = false,
  ): Promise<T> {
    const response = await request(url, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    if (response.ok) {
      return parse(response, schema);
    }

    if (response.status !== 401) {
      throw await apiError(response);
    }

    if (renewed) {
      throw new GoogleError("reconnect", "Google refused the access token");
    }

    // Revoked or expired early: a new access token settles which of the two it is.
    access = undefined;

    return call(url, schema, body, true);
  }

  const admin = urlOf(app, "analyticsAdmin");
  const data = urlOf(app, "analyticsData");
  const search = urlOf(app, "searchConsole");

  return {
    /** Every GA4 property the account can read. */
    async listGa4Properties(): Promise<Ga4Property[]> {
      const properties: Ga4Property[] = [];
      let pageToken = "";

      do {
        const page = await call(
          `${admin}/accountSummaries?${new URLSearchParams({ pageSize: "200", ...(pageToken && { pageToken }) }).toString()}`,
          accountSummariesSchema,
        );

        for (const account of page.accountSummaries) {
          for (const p of account.propertySummaries) {
            properties.push({
              id: p.property.replace("properties/", ""),
              name: p.displayName,
              account: account.displayName,
            });
          }
        }

        pageToken = page.nextPageToken;
      } while (pageToken);

      return properties;
    },

    getGa4Property: (propertyId: string) =>
      call(`${admin}/properties/${propertyId}`, propertySchema),

    runGa4Report: (propertyId: string, body: Ga4ReportRequest) =>
      call(`${data}/properties/${propertyId}:runReport`, ga4ReportSchema, body),

    /** Properties whose data the account may read, `sc-domain:` and URL-prefix alike. */
    async listSearchConsoleSites(): Promise<string[]> {
      const { siteEntry } = await call(`${search}/sites`, sitesSchema);

      return siteEntry
        .filter((s) => s.permissionLevel !== "siteUnverifiedUser")
        .map((s) => s.siteUrl)
        .toSorted();
    },

    querySearchAnalytics: (siteUrl: string, body: SearchAnalyticsRequest) =>
      call(
        `${search}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
        searchAnalyticsSchema,
        body,
      ),
  };
}

export type GoogleApi = ReturnType<typeof createGoogleApi>;

export interface Ga4Property {
  id: string;
  name: string;
  account: string;
}

const accountSummariesSchema = z.object({
  accountSummaries: z
    .array(
      z.object({
        displayName: z.string().default(""),
        propertySummaries: z
          .array(
            z.object({
              property: z.string().regex(/^properties\/\d+$/),
              displayName: z.string().default(""),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
  nextPageToken: z.string().default(""),
});

const propertySchema = z.object({
  displayName: z.string().default(""),
  /** An IANA name; report dates are days in it. */
  timeZone: z.string().default("UTC"),
  createTime: z.string(),
});

export interface Ga4ReportRequest {
  dateRanges: [{ startDate: string; endDate: string }];
  dimensions: { name: string }[];
  metrics: { name: string }[];
  dimensionFilter?: unknown;
  orderBys: { dimension: { dimensionName: string } }[];
  limit: number;
  offset: number;
}

const valuesSchema = z.array(z.object({ value: z.string().default("") }));

// Google leaves empty lists out of its answers.
const ga4ReportSchema = z.object({
  rows: z
    .array(
      z.object({
        dimensionValues: valuesSchema,
        metricValues: valuesSchema,
      }),
    )
    .default([]),
  rowCount: z.number().default(0),
  metadata: z
    .object({
      dataLossFromOtherRow: z.boolean().default(false),
      subjectToThresholding: z.boolean().default(false),
    })
    .default({ dataLossFromOtherRow: false, subjectToThresholding: false }),
});

export type Ga4Report = z.infer<typeof ga4ReportSchema>;

const sitesSchema = z.object({
  siteEntry: z
    .array(z.object({ siteUrl: z.string(), permissionLevel: z.string() }))
    .default([]),
});

export interface SearchAnalyticsRequest {
  startDate: string;
  endDate: string;
  dimensions: ("date" | "query" | "page")[];
  type: "web";
  rowLimit: number;
  startRow: number;
}

const searchAnalyticsSchema = z.object({
  rows: z
    .array(
      z.object({
        keys: z.array(z.string()).default([]),
        clicks: z.number(),
        impressions: z.number(),
        position: z.number(),
      }),
    )
    .default([]),
});

export type SearchAnalyticsRow = z.infer<
  typeof searchAnalyticsSchema
>["rows"][number];
