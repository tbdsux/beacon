import { describe, expect, it } from "vitest";
import { analyticsSearchSchema } from "@/features/analytics/search-schema";
import { filtersSchema } from "./analytics";

const is = (...values: string[]) => ({ op: "is" as const, values });

describe("filtersSchema", () => {
  it("accepts dimensions and event properties", () => {
    expect(
      filtersSchema.safeParse({
        country: { op: "isNot", values: ["US", "DE"] },
        "prop:plan": is("pro"),
      }).success,
    ).toBe(true);
  });

  it("accepts the longest values a breakdown row can show", () => {
    // A referrer URL is two 500-code-point fields; emoji take two UTF-16 units each.
    expect(
      filtersSchema.safeParse({ referrerUrl: is("\u{1F600}".repeat(1000)) })
        .success,
    ).toBe(true);
    expect(
      filtersSchema.safeParse({ path: is("x".repeat(2001)) }).success,
    ).toBe(false);
  });

  it("rejects unknown keys, empty property names, empty values and too many filters", () => {
    for (const filters of [
      { bogus: is("x") },
      { "prop:": is("x") },
      { path: { op: "is", values: [] } },
      { path: is("") },
      Object.fromEntries(
        Array.from({ length: 21 }, (_, i) => [`prop:p${i}`, is("x")]),
      ),
    ]) {
      expect(filtersSchema.safeParse(filters).success).toBe(false);
    }
  });
});

describe("analyticsSearchSchema", () => {
  it("reads filters saved as bare values before operators existed", () => {
    expect(
      analyticsSearchSchema.parse({ filters: { country: "US" } }).filters,
    ).toEqual({ country: is("US") });
  });

  it("drops only the filters it cannot read", () => {
    expect(
      analyticsSearchSchema.parse({
        filters: {
          bogus: "x",
          path: { op: "is", values: ["x".repeat(5000)] },
          country: "US",
        },
      }).filters,
    ).toEqual({ country: is("US") });
    expect(analyticsSearchSchema.parse({ filters: "nope" }).filters).toEqual(
      {},
    );
  });

  it("keeps the first filters up to the limit", () => {
    const filters = Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => [`prop:p${i}`, is("x")]),
    );
    const kept = analyticsSearchSchema.parse({ filters }).filters;

    expect(Object.keys(kept)).toHaveLength(20);
    expect(kept["prop:p0"]).toEqual(is("x"));
  });

  it("ignores a goal that is not an id", () => {
    const goal = "0d9a1c52-7d0c-4f0e-8f43-6b1f3f0f9a11";

    expect(analyticsSearchSchema.parse({ goal }).goal).toBe(goal);
    expect(analyticsSearchSchema.parse({ goal: "x" }).goal).toBeUndefined();
  });
});
