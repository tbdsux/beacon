import type { ImportedRow } from "@beacon/db-clickhouse";
import { describe, expect, it } from "vitest";
import {
  ImportWriter,
  runSteps,
  type ImportReader,
  type ImportStore,
} from "./reader";

/** Keeps rows like ClickHouse and the cursor like Postgres, across attempts. */
function fakeStore() {
  const rows: { step: number; row: ImportedRow }[] = [];
  let cursor = 0;
  let deleted = false;
  const open = (): ImportStore => ({
    cursor,
    clearFrom: (step) => {
      rows.splice(0, Infinity, ...rows.filter((r) => r.step < step));

      return Promise.resolve();
    },
    insert: (step, batch) => {
      rows.push(...batch.map((row) => ({ step, row })));

      return Promise.resolve();
    },
    finishStep: (step) => {
      cursor = step + 1;

      return Promise.resolve(!deleted);
    },
  });

  return {
    open,
    visitors: () => rows.reduce((sum, { row }) => sum + row.visitors, 0),
    remove: () => {
      deleted = true;
    },
  };
}

/** Three days with 10 visitors each; fails once in the middle of the step it is told to. */
function reader(failAt?: number): ImportReader {
  let failed = false;

  return {
    steps: 3,
    async read(step, out) {
      await out.total({
        date: `2026-01-0${step + 1}`,
        visitors: 10,
        count: 10,
      });

      if (step === failAt && !failed) {
        failed = true;
        // The rows of an unfinished step did reach ClickHouse.
        await out.flush();

        throw new Error("connection lost");
      }
    },
  };
}

const never = () => false;

describe("runSteps", () => {
  it("counts nothing twice when a step fails half-way and is retried", async () => {
    const store = fakeStore();
    const source = reader(1);

    await expect(runSteps(source, store.open(), never)).rejects.toThrow(
      "connection lost",
    );
    expect(store.visitors()).toBe(20);
    await expect(runSteps(source, store.open(), never)).resolves.toBe("done");
    expect(store.visitors()).toBe(30);
    // A job that is delivered again after it finished changes nothing.
    await expect(runSteps(source, store.open(), never)).resolves.toBe("done");
    expect(store.visitors()).toBe(30);
  });

  it("pauses between steps and goes on where it stopped", async () => {
    const store = fakeStore();
    let checks = 0;

    await expect(
      runSteps(reader(), store.open(), () => ++checks > 2),
    ).resolves.toBe("paused");
    expect(store.visitors()).toBe(20);
    await expect(runSteps(reader(), store.open(), never)).resolves.toBe("done");
    expect(store.visitors()).toBe(30);
  });

  it("stops when the import was deleted", async () => {
    const store = fakeStore();

    store.remove();

    await expect(runSteps(reader(), store.open(), never)).resolves.toBe(
      "deleted",
    );
    expect(store.visitors()).toBe(10);
  });
});

describe("ImportWriter", () => {
  it("leaves out missing values and clips long ones", async () => {
    const rows: ImportedRow[] = [];
    const out = new ImportWriter((batch) => {
      rows.push(...batch);

      return Promise.resolve();
    });
    const add = (value: string | null) =>
      out.add({
        date: "2026-01-01",
        dimension: "pages",
        value,
        visitors: 1,
        count: 1,
      });

    await add("(not set)");
    await add(null);
    await add("é".repeat(600));
    await out.flush();

    expect(rows.map((r) => r.value)).toEqual(["é".repeat(500)]);
  });
});
