import type { MetricType } from "@beacon/shared";
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { metrics } from "./metrics";

const getMetric = vi.hoisted(() => vi.fn(() => Promise.resolve([])));
const access = vi.hoisted(() => ({ shared: true }));

vi.mock("@beacon/db-clickhouse", () => ({ getMetric }));
vi.mock("../../services", () => ({ getServices: () => ({}) }));
vi.mock("../../auth/website-access", () => ({
  requireAnalyticsAccess: () => Promise.resolve(access),
}));

const run = (type: MetricType) =>
  call(
    metrics,
    {
      websiteId: "11111111-1111-4111-8111-111111111111",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-02T00:00:00.000Z",
      type,
    },
    {
      context: {
        request: new Request("http://localhost"),
        resHeaders: new Headers(),
      },
    },
  );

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

  it("serves notFound to members", async () => {
    access.shared = false;

    await expect(run("notFound")).resolves.toEqual([]);
  });
});
