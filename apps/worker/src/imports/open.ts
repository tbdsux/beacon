import { join } from "node:path";
import { addDays, dayIn, getFirstDay } from "@beacon/db-clickhouse";
import { imports, withGoogle, type websites } from "@beacon/db-postgres";
import { decryptSecret, type GoogleApi } from "@beacon/shared/server";
import { eq } from "drizzle-orm";
import type { WorkerDeps } from "../lib/deps";
import { ga4Reader } from "./ga4";
import { plausibleReader } from "./plausible";
import { ImportError, type ImportReader } from "./reader";
import { umamiApi, umamiReader, type ImportDay } from "./umami";

type ImportRecord = typeof imports.$inferSelect;
type Website = typeof websites.$inferSelect;

/** Where the dashboard puts an uploaded Plausible export (the volume it shares with the worker). */
export const uploadPath = (exportsDir: string, importId: string) =>
  join(exportsDir, "imports", `${importId}.zip`);

/**
 * The days to ask an API for: from `first` to yesterday, or to the day before Beacon's own first
 * event, since later days are never shown. Saved on the first attempt so that steps stay the same.
 */
async function planDays(
  deps: WorkerDeps,
  row: ImportRecord,
  website: Website,
  source: { first: string; timeZone: string },
): Promise<{ startDate: string; endDate: string }> {
  if (row.startDate && row.endDate) {
    return { startDate: row.startDate, endDate: row.endDate };
  }

  const yesterday = addDays(dayIn(source.timeZone, Date.now()), -1);
  const ownFirst = await getFirstDay(
    deps.clickhouse,
    website.id,
    website.timezone,
  );
  const before = ownFirst ? addDays(ownFirst, -1) : yesterday;
  const endDate = before < yesterday ? before : yesterday;

  if (source.first > endDate) {
    throw new ImportError(
      ownFirst
        ? `Nothing to import: this website has its own data since ${ownFirst}, and the source has none before that.`
        : "Nothing to import: the source has no full day of data yet.",
    );
  }

  const plan = { startDate: source.first, endDate };

  await deps.db.update(imports).set(plan).where(eq(imports.id, row.id));

  return plan;
}

async function openGa4(
  api: GoogleApi,
  deps: WorkerDeps,
  row: ImportRecord,
  website: Website,
): Promise<ImportReader> {
  const propertyId = row.config.propertyId!;
  const property = await api.getGa4Property(propertyId);
  const plan = await planDays(deps, row, website, {
    first: dayIn(property.timeZone, new Date(property.createTime)),
    timeZone: property.timeZone,
  });

  return ga4Reader(api, { propertyId, domain: website.domain, ...plan });
}

/** ClickHouse knows where each day starts in the site's timezone, clock changes included. */
async function dayBounds(
  { clickhouse }: WorkerDeps,
  plan: { startDate: string; endDate: string },
  timeZone: string,
): Promise<ImportDay[]> {
  const result = await clickhouse.query({
    query: `SELECT toString({from:Date} + number) AS date,
                   toUnixTimestamp(toDateTime({from:Date} + number, {tz:String})) * 1000 AS start,
                   toUnixTimestamp(toDateTime({from:Date} + number + 1, {tz:String})) * 1000 AS end
            FROM numbers(dateDiff('day', {from:Date}, {to:Date}) + 1)`,
    query_params: { from: plan.startDate, to: plan.endDate, tz: timeZone },
    format: "JSONEachRow",
  });

  return result.json<ImportDay>();
}

/** Umami's own earliest day. On ClickHouse it answers 1970 for a website without data, not null. */
const UMAMI_FIRST_DAY = new Date("2000-01-01");

async function openUmami(
  deps: WorkerDeps,
  row: ImportRecord,
  website: Website,
): Promise<ImportReader> {
  const { umamiUrl, umamiWebsiteId } = row.config;

  if (!row.secretEncrypted) {
    throw new ImportError("The saved API key is gone. Start a new import.");
  }

  const api = umamiApi({
    url: umamiUrl!,
    websiteId: umamiWebsiteId!,
    apiKey: decryptSecret(row.secretEncrypted, deps.env.AUTH_SECRET),
  });
  const { startDate } = await api.dateRange();

  if (!startDate || startDate < UMAMI_FIRST_DAY) {
    throw new ImportError("Nothing to import: this Umami website has no data.");
  }

  const plan = await planDays(deps, row, website, {
    first: dayIn(website.timezone, startDate),
    timeZone: website.timezone,
  });

  return umamiReader(api, await dayBounds(deps, plan, website.timezone));
}

/** Opens the import's source for `run` and closes it afterwards. */
export async function withReader<T>(
  deps: WorkerDeps,
  row: ImportRecord,
  website: Website,
  run: (reader: ImportReader) => Promise<T>,
): Promise<T> {
  switch (row.source) {
    case "ga4":
      return withGoogle(
        { db: deps.db, authSecret: deps.env.AUTH_SECRET },
        website.id,
        "analytics",
        async (api) => run(await openGa4(api, deps, row, website)),
      );
    case "umami":
      return run(await openUmami(deps, row, website));
    case "plausible": {
      const reader = await plausibleReader(
        uploadPath(deps.env.EXPORTS_DIR, row.id),
      );

      try {
        return await run(reader);
      } finally {
        reader.close();
      }
    }
  }
}
