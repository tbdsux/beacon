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

  it("drops filters it cannot read instead of failing the page", () => {
    expect(
      analyticsSearchSchema.parse({ filters: { bogus: "x" } }).filters,
    ).toEqual({});
  });
});
