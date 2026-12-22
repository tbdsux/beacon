import { describe, expect, it } from "vitest";
import { alertInputSchema } from "./alerts";

const rule = (type: "spike" | "zero_traffic", threshold?: number) => ({
  websiteId: "6f1c1b7e-8a4e-4f7a-9a51-2a3f0e8c1d22",
  type,
  channel: "email" as const,
  config: { target: "ops@example.com", threshold },
  isActive: true,
});

describe("alertInputSchema", () => {
  it("accepts whole-hour zero-traffic windows and fractional spike multipliers", () => {
    expect(alertInputSchema.safeParse(rule("zero_traffic", 24)).success).toBe(
      true,
    );
    expect(alertInputSchema.safeParse(rule("spike", 1.5)).success).toBe(true);
  });

  it("rejects zero-traffic windows that are fractional or out of range", () => {
    for (const hours of [0.4, 721]) {
      const result = alertInputSchema.safeParse(rule("zero_traffic", hours));

      expect(result.error?.issues[0]?.path).toEqual(["config", "threshold"]);
    }
  });
});

describe("alertInputSchema for metric rules", () => {
  const goalId = "0d9a1c52-7d0c-4f0e-8f43-6b1f3f0f9a11";
  const metric = (config: object, goal: string | null = null) =>
    alertInputSchema.safeParse({
      ...rule("spike"),
      type: "metric",
      goalId: goal,
      config: { target: "ops@example.com", windowHours: 168, ...config },
    });
  const lcp = { metric: "LCP", direction: "above", threshold: 2500 };
  const signup = {
    metric: "goalConversionRate",
    direction: "below",
    threshold: 2,
  };

  it("accepts a goal rate, a page's LCP and revenue in one currency", () => {
    expect(metric(signup, goalId).success).toBe(true);
    expect(
      metric({ ...lcp, filters: { path: { op: "is", values: ["/pricing"] } } })
        .success,
    ).toBe(true);
    expect(
      metric({
        metric: "revenue",
        currency: "EUR",
        direction: "below",
        threshold: 0.5,
      }).success,
    ).toBe(true);
  });

  it("rejects rules the worker could not evaluate", () => {
    for (const [config, goal, path] of [
      [signup, null, "goalId"],
      [{ ...signup, threshold: 101 }, goalId, "config.threshold"],
      [{ ...lcp, threshold: undefined }, null, "config.threshold"],
      [{ ...lcp, direction: undefined }, null, "config.direction"],
      [{ ...lcp, windowHours: undefined }, null, "config.windowHours"],
      [{ ...lcp, windowHours: 5 }, null, "config.windowHours"],
      [{ ...lcp, metric: undefined }, null, "config.metric"],
      [{ ...lcp, metric: "revenue" }, null, "config.currency"],
      [
        { ...lcp, filters: { utmSource: { op: "is", values: ["x"] } } },
        null,
        "config.filters",
      ],
    ] as const) {
      expect(metric(config, goal).error?.issues[0]?.path.join(".")).toBe(path);
    }
  });

  it("drops a goal the rule does not use, so deleting it keeps the rule", () => {
    expect(metric(lcp, goalId).data?.goalId).toBeNull();
    expect(metric(signup, goalId).data?.goalId).toBe(goalId);
  });
});
