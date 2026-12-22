import type { Filter, Filters } from "@beacon/shared";
import { describe, expect, it } from "vitest";
import { readSegment, sameFilters } from "./read-segment";

const country: Filter = { op: "is", values: ["US"] };
const path: Filter = { op: "contains", values: ["/docs"] };

describe("readSegment", () => {
  it("drops a filter this version doesn't know and keeps the rest", () => {
    const stored = {
      id: "s1",
      name: "US docs",
      createdAt: new Date(),
      filters: {
        country,
        path,
        retired_key: { op: "is", values: ["x"] },
        browser: { op: "retired_op", values: ["Chrome"] },
      } as unknown as Filters,
    };

    expect(readSegment(stored)).toEqual({
      id: "s1",
      name: "US docs",
      filters: { country, path },
    });
  });
});

describe("sameFilters", () => {
  it("ignores key order only", () => {
    expect(sameFilters({ country, path }, { path, country })).toBe(true);
    expect(sameFilters({ country, path }, { country })).toBe(false);
    expect(
      sameFilters({ country }, { country: { op: "isNot", values: ["US"] } }),
    ).toBe(false);
  });
});
