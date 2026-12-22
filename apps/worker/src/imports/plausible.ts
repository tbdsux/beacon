import { pipeline } from "node:stream/promises";
import type { MetricType } from "@beacon/shared";
import { CsvError, parse, type InfoRecord } from "csv-parse";
import { openPromise, type Entry } from "yauzl";
import {
  browserName,
  countryCode,
  deviceName,
  referrerParts,
  systemName,
} from "./names";
import { ImportError, type ImportReader, type ImportWriter } from "./reader";

const MAX_ENTRIES = 1000;
/** Unpacked. A zip holds text at up to 1,000 times its own size, so the packed size says little. */
const MAX_TOTAL_BYTES = 2 * 1024 ** 3;
const MAX_RECORD_CHARS = 100_000;
const OUTBOUND = "Outbound Link: Click";
const DOWNLOAD = "File Download";

/** One row by column name, with its numbers checked. */
type Row = Record<string, string>;
type Value = [dimension: MetricType, value: string | null | undefined];

interface Table {
  /** Columns that have to be there; numbers are checked in every row. */
  text: string[];
  numbers: string[];
  count: string;
  values?: (row: Row) => Value[];
}

const SESSION_COLUMNS = ["visitors", "pageviews"];

/** `imported_<table>_<from>_<to>.csv`, one row per day and value (Plausible's lib/plausible/exports.ex). */
const TABLES: Record<string, Table> = {
  visitors: {
    text: [],
    numbers: ["visitors", "pageviews", "bounces", "visits", "visit_duration"],
    count: "pageviews",
  },
  sources: {
    text: [
      "referrer",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
    ],
    numbers: SESSION_COLUMNS,
    count: "pageviews",
    values: (r) => {
      const referrer = referrerParts(r.referrer ?? "");

      return [
        ["referrers", referrer?.host],
        ["referrerUrls", referrer?.url],
        ["utmSource", r.utm_source],
        ["utmMedium", r.utm_medium],
        ["utmCampaign", r.utm_campaign],
        ["utmContent", r.utm_content],
        ["utmTerm", r.utm_term],
      ];
    },
  },
  pages: {
    text: ["page"],
    numbers: SESSION_COLUMNS,
    count: "pageviews",
    values: (r) => [["pages", r.page]],
  },
  entry_pages: {
    text: ["entry_page"],
    numbers: ["visitors", "entrances"],
    count: "entrances",
    values: (r) => [["entry", r.entry_page]],
  },
  exit_pages: {
    text: ["exit_page"],
    numbers: ["visitors", "exits"],
    count: "exits",
    values: (r) => [["exit", r.exit_page]],
  },
  // Regions and cities are ISO and GeoNames codes there, not the names Beacon shows.
  locations: {
    text: ["country"],
    numbers: SESSION_COLUMNS,
    count: "pageviews",
    values: (r) => [["countries", countryCode(r.country ?? "")]],
  },
  devices: {
    text: ["device"],
    numbers: SESSION_COLUMNS,
    count: "pageviews",
    values: (r) => [["devices", r.device && deviceName(r.device)]],
  },
  browsers: {
    text: ["browser", "browser_version"],
    numbers: SESSION_COLUMNS,
    count: "pageviews",
    values: (r) => {
      const name = r.browser && browserName(r.browser);
      // Beacon keeps major versions only.
      const version = /^\d+/.exec(r.browser_version ?? "")?.[0];

      return [
        ["browsers", name],
        ["browserVersions", name && version && `${name} ${version}`],
      ];
    },
  },
  operating_systems: {
    text: ["operating_system", "operating_system_version"],
    numbers: SESSION_COLUMNS,
    count: "pageviews",
    values: (r) => {
      const name = r.operating_system && systemName(r.operating_system);
      const version = /^\d[\w.]*/.exec(r.operating_system_version ?? "")?.[0];

      return [
        ["os", name],
        ["osVersions", name && version && `${name} ${version}`],
      ];
    },
  },
  custom_events: {
    text: ["name", "link_url"],
    numbers: ["visitors", "events"],
    count: "events",
    values: (r) => {
      switch (r.name) {
        case OUTBOUND:
          return [["outbound", r.link_url]];
        case DOWNLOAD:
          return [["downloads", r.link_url]];
        default:
          return [["events", r.name]];
      }
    },
  },
};

const FILE_RE = /^(?:.*\/)?(?:imported_)?([a-z_]+?)(?:_\d{8}_\d{8})?\.csv$/;

function tableOf(entry: Entry): string | undefined {
  const name = FILE_RE.exec(entry.fileName)?.[1];

  return name !== undefined && Object.hasOwn(TABLES, name) ? name : undefined;
}

/** A real day between the first ClickHouse can hold and tomorrow (the site may be ahead of UTC). */
function isDay(value: string | undefined): value is string {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value ?? "")
    ? Date.parse(value!)
    : Number.NaN;

  return (
    time >= 0 &&
    time <= Date.now() + 86_400_000 &&
    new Date(time).toISOString().startsWith(value!)
  );
}

async function readTable(
  file: string,
  table: Table,
  stream: NodeJS.ReadableStream,
  out: ImportWriter,
): Promise<void> {
  const needed = ["date", ...table.text, ...table.numbers];
  const parser = parse({
    bom: true,
    info: true,
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: true,
    max_record_size: MAX_RECORD_CHARS,
  });
  let header: string[] | undefined;

  await pipeline(stream, parser, async (records) => {
    for await (const { info, record } of records as AsyncIterable<{
      info: InfoRecord;
      record: string[];
    }>) {
      if (!header) {
        header = record.map((name) => name.trim());

        const missing = needed.filter((name) => !header!.includes(name));

        if (missing.length > 0) {
          throw new ImportError(
            `${file} has no column ${missing.join(", ")}. Upload the zip as Plausible exported it.`,
          );
        }

        continue;
      }

      const row: Row = Object.fromEntries(
        header.map((name, i) => [name, record[i] ?? ""]),
      );
      const bad =
        record.length !== header.length
          ? "wrong number of columns"
          : isDay(row.date)
            ? table.numbers
                .filter((name) => !/^\d{1,15}$/.test(row[name] ?? ""))
                .map((name) => `${name} is not a whole number`)[0]
            : "date is not a day";

      if (bad) {
        out.skip(`${file}, line ${info.lines}: ${bad}`);
      } else {
        await writeRow(table, row, out);
      }
    }
  });
}

async function writeRow(
  table: Table,
  row: Row,
  out: ImportWriter,
): Promise<void> {
  const date = row.date!;
  const visitors = Number(row.visitors);
  const count = Number(row[table.count]);

  if (!table.values) {
    await out.total({
      date,
      visitors,
      count,
      visits: Number(row.visits),
      bounces: Number(row.bounces),
      duration: Number(row.visit_duration),
    });

    return;
  }

  for (const [dimension, value] of table.values(row)) {
    await out.add({ date, dimension, value, visitors, count });
  }
}

/** One step per known CSV file. Nothing is unpacked to disk, so names inside the zip cannot escape. */
export async function plausibleReader(
  path: string,
): Promise<ImportReader & { close(): void }> {
  const zip = await openPromise(path, {
    lazyEntries: true,
    autoClose: false,
  }).catch((error: unknown) => {
    // A missing file is our problem (or an expired upload); anything else is not a zip.
    throw (error as NodeJS.ErrnoException).code === "ENOENT"
      ? new ImportError("The uploaded file is gone. Upload it again.")
      : new ImportError("The file is not a readable zip archive");
  });

  try {
    if (zip.entryCount > MAX_ENTRIES) {
      throw new ImportError(`The zip has more than ${MAX_ENTRIES} files`);
    }

    const entries: { entry: Entry; name: string }[] = [];
    let bytes = 0;

    for await (const entry of zip.eachEntry()) {
      const name = tableOf(entry);

      if (!name) {
        continue;
      }

      bytes += entry.uncompressedSize;

      if (bytes > MAX_TOTAL_BYTES) {
        throw new ImportError("The zip unpacks to more than 2 GB");
      }

      if (entries.some((e) => e.name === name)) {
        throw new ImportError(`The zip has two files with ${name} data`);
      }

      entries.push({ entry, name });
    }

    if (!entries.some((e) => e.name === "visitors")) {
      throw new ImportError(
        "No imported_visitors file in the zip. Upload the export from Plausible's site settings.",
      );
    }

    return {
      steps: entries.length,
      async read(step, out) {
        const { entry, name } = entries[step]!;
        const file = entry.fileName.split("/").at(-1)!;

        try {
          // yauzl stops when an entry unpacks to more than the size checked above.
          await readTable(
            file,
            TABLES[name]!,
            await zip.openReadStreamPromise(entry),
            out,
          );
        } catch (error) {
          throw readError(file, error);
        }
      },
      close: () => zip.close(),
    };
  } catch (error) {
    zip.close();

    throw error instanceof ImportError
      ? error
      : new ImportError("The file is not a readable zip archive", {
          cause: error,
        });
  }
}

const isZlibError = (error: Error) =>
  "code" in error &&
  typeof error.code === "string" &&
  error.code.startsWith("Z_");

/** Broken data fails for good; ClickHouse and disk errors stay as they are, to be retried. */
function readError(file: string, error: unknown): unknown {
  if (error instanceof CsvError) {
    return new ImportError(`${file} is not valid CSV (${error.code})`);
  }

  return error instanceof Error &&
    (isZlibError(error) ||
      /bytes in the stream|compress|encrypt|local file header/i.test(
        error.message,
      ))
    ? new ImportError(`${file} is damaged in the zip`)
    : error;
}
