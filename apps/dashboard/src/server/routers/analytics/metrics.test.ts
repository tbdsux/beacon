import type { MetricType } from "@beacon/shared";
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { metrics } from "./metrics";
import { overview } from "./overview";
import { timeseries } from "./timeseries";

const getMetric = vi.hoisted(() => vi.fn(() => Promise.resolve([])));
const getOverview = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
const getTimeseries = vi.hoisted(() => vi.fn(() => Promise.resolve([])));
const access = vi.hoisted(() => ({
  shared: true,
  website: { timezone: "UTC" },
}));

vi.mock("@beacon/db-clickhouse", () => ({
  getMetric,
  getOverview,
  getTimeseries,
}));
vi.mock("../../services", () => ({ getServices: () => ({}) }));
vi.mock("./_imported", () => ({
  importedHistory: () => Promise.resolve(null),
}));
vi.mock("../../auth/website-access", () => ({
  requireAnalyticsAccess: () => Promise.resolve(access),
}));

const range = {
  websiteId: "11111111-1111-4111-8111-111111111111",
  from: "2026-01-01T00:00:00.000Z",
  to: "2026-01-02T00:00:00.000Z",
};
const options = {
  context: {
    request: new Request("http://localhost"),
    resHeaders: new Headers(),
  },
};
const run = (type: MetricType) => call(metrics, { ...range, type }, options);

describe("analytics.metrics", () => {
  beforeEach(() => {
    getMetric.mockClear();
    access.shared = true;
  });

  it.each(["notFound", "forms"] as const)(
    "keeps %s off share links",
    async (type) => {
      await expect(run(type)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(getMetric).not.toHaveBeenCalled();
    },
  );

  it("still serves pages on share links", async () => {
    await expect(run("pages")).resolves.toEqual([]);
  });

  it.each([true, false])(
    "tells every query whether a share link asks (%s)",
    async (shared) => {
      access.shared = shared;
      await run("pages");
      await call(overview, range, options);
      await call(timeseries, range, options);

      for (const query of [getMetric, getOverview, getTimeseries]) {
        expect(query).toHaveBeenLastCalledWith(
          undefined,
          expect.objectContaining({ shared }),
        );
      }
    },
  );

  it("serves notFound to members", async () => {
    access.shared = false;

    await expect(run("notFound")).resolves.toEqual([]);
  });
});
