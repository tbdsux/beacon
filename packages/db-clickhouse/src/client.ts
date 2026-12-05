import { createClient } from "@clickhouse/client";

export type { ClickHouseClient } from "@clickhouse/client";

export interface ClickhouseOptions {
  url: string;
  username?: string | undefined;
  password?: string | undefined;
  // Idle-socket timeout in ms; long exports send nothing until their sort finishes.
  requestTimeout?: number | undefined;
}

export function createClickhouse({
  url,
  username,
  password,
  requestTimeout,
}: ClickhouseOptions) {
  return createClient({
    url,
    username,
    password,
    request_timeout: requestTimeout,
    clickhouse_settings: {
      // Return UInt64 as JSON numbers; analytics counts stay far below 2^53.
      output_format_json_quote_64bit_integers: 0,
      // A raised timeout needs periodic progress headers so idle proxies keep the socket open.
      ...(requestTimeout
        ? {
            send_progress_in_http_headers: 1,
            http_headers_progress_interval_ms: "110000",
          }
        : {}),
    },
  });
}
