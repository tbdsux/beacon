import * as schema from "@beacon/db-postgres";
import { drizzle } from "drizzle-orm/pg-proxy";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkerDeps } from "../lib/deps";
import { expireImportDays } from "./cleanup";

afterEach(() => vi.useRealTimers());

describe("expireImportDays", () => {
  it("moves an import's dates to the first day retention keeps", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-30T03:00:00Z") });

    const statements: { sql: string; params: unknown[] }[] = [];
    const db = drizzle(
      (sql, params) => {
        statements.push({ sql, params: params as unknown[] });

        return Promise.resolve({ rows: [] });
      },
      { schema, casing: "snake_case" },
    );

    await expireImportDays({ db } as unknown as WorkerDeps, 10);

    // At 03:00, 10 days back is in the middle of 20 June, so ClickHouse deletes that day.
    expect(statements).toEqual([
      {
        sql: expect.stringMatching(
          /set "start_date" = \$1, "end_date" = \$2 where .*"end_date" < \$4\)$/,
        ) as string,
        params: [null, null, "completed", "2026-06-21"],
      },
      {
        sql: expect.stringMatching(
          /set "start_date" = \$1 where .*"start_date" < \$3 and .*"end_date" >= \$4\)$/,
        ) as string,
        params: ["2026-06-21", "completed", "2026-06-21", "2026-06-21"],
      },
    ]);
  });
});
