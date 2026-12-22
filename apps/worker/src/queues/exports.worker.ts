import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseJobData } from "@beacon/queue";
import { EventType } from "@beacon/shared";
import { UnrecoverableError, Worker } from "bullmq";
import type { WorkerDeps } from "../lib/deps";

const MAX_EXPORT_BYTES = 2 * 1024 ** 3;

/**
 * Prefixes `'` to visitor text a spreadsheet would run as a formula (CSV injection): a leading
 * tab or line break, or a trigger after leading whitespace, which LibreOffice skips.
 */
export function csvSafe(column: string): string {
  return `if(match(${column}, '^[ \\t\\r\\n]*[=+@-]|^[\\t\\r\\n]'), concat('''', ${column}), ${column}) AS ${column}`;
}

export function exportColumns(csv: boolean): string {
  const text = (column: string) => (csv ? csvSafe(column) : column);

  return [
    "formatDateTime(created_at, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS timestamp",
    "event_type",
    text("event_name"),
    "toJSONString(event_props) AS event_props",
    ...[
      "hostname",
      "url_path",
      "url_query",
      "page_title",
      "referrer_domain",
      "referrer_path",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "browser",
      "browser_version",
      "os",
      "os_version",
      "device_type",
      "screen",
      "language",
    ].map(text),
    "toStringCutToZero(country) AS country",
    text("region"),
    text("city"),
    "visit_id",
  ].join(", ");
}

/** Fails the export once it outgrows the disk budget instead of filling the volume. */
async function* capped(source: AsyncIterable<Buffer>) {
  let bytes = 0;

  for await (const chunk of source) {
    bytes += chunk.length;

    if (bytes > MAX_EXPORT_BYTES) {
      throw new UnrecoverableError(
        "Export exceeds 2 GiB; choose a shorter range",
      );
    }

    yield chunk;
  }
}

/** Streams raw events straight from ClickHouse to a file the dashboard serves for 24 hours. */
export function createExportsWorker(deps: WorkerDeps) {
  return new Worker(
    "exports",
    async (job) => {
      if (job.name !== "export-website-report") {
        throw new UnrecoverableError(`Unknown exports job ${job.name}`);
      }

      // The id becomes a file name.
      if (!job.id || !/^[\w-]+$/.test(job.id)) {
        throw new UnrecoverableError(`Invalid export job id ${job.id}`);
      }

      const data = parseJobData("exports", "export-website-report", job.data);
      const csv = data.format === "csv";
      const file = join(
        deps.env.EXPORTS_DIR,
        `${job.id}.${csv ? "csv" : "ndjson"}`,
      );
      const part = `${file}.part`;

      await mkdir(deps.env.EXPORTS_DIR, { recursive: true });

      // Write to a temp name so a retried job never serves a half-written file.
      try {
        const result = await deps.clickhouse.exec({
          query: `SELECT ${exportColumns(csv)} FROM analytics.events
                  WHERE website_id = {websiteId:UUID}
                    AND created_at >= {from:DateTime64(3, 'UTC')} AND created_at < {to:DateTime64(3, 'UTC')}
                    AND event_type != ${EventType.Engagement}
                  ORDER BY created_at FORMAT ${csv ? "CSVWithNames" : "JSONEachRow"}`,
          query_params: {
            websiteId: data.websiteId,
            from: new Date(data.from),
            to: new Date(data.to),
          },
          // The sort can't use the table's order key; spill to disk instead of hitting the memory cap.
          clickhouse_settings: { max_bytes_before_external_sort: "268435456" },
        });

        await pipeline(result.stream, capped, createWriteStream(part));
        await rename(part, file);
      } catch (error) {
        await rm(part, { force: true });

        throw error;
      }

      return { file };
    },
    { connection: deps.connection, concurrency: 2 },
  );
}
