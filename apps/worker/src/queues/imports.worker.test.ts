import * as schema from "@beacon/db-postgres";
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";
import type { WorkerDeps } from "../lib/deps";
import { settleInterrupted } from "./imports.worker";

const id = "11111111-1111-4111-8111-111111111111";

/** Records the statements instead of running them. */
function fakeDeps() {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(
    (sql, params) => {
      statements.push({ sql, params: params as unknown[] });

      return Promise.resolve({ rows: [] });
    },
    { schema, casing: "snake_case" },
  );

  return { statements, deps: { db } as unknown as WorkerDeps };
}

describe("settleInterrupted", () => {
  it("frees a sync that still looks busy, and keeps the reason of one that failed by itself", async () => {
    const { statements, deps } = fakeDeps();

    await settleInterrupted(deps, {
      name: "sync-search-console",
      data: { linkId: id },
    });

    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).toMatch(
      /^update "app"\."search_console_links" set "progress" = \$1, .*"progress" is not null\)$/,
    );
    expect(statements[0]!.params).toEqual([
      null,
      null,
      expect.stringContaining("interrupted too often"),
      id,
    ]);
  });

  it("fails an interrupted import and leaves other jobs alone", async () => {
    const { statements, deps } = fakeDeps();

    await settleInterrupted(deps, {
      name: "run-import",
      data: { importId: id },
    });
    await settleInterrupted(deps, {
      name: "dispatch-search-console",
      data: {},
    });

    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).toMatch(/^update "app"\."imports" /);
    expect(statements[0]!.params).toContain("failed");
  });
});
