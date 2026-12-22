import { describe, expect, it } from "vitest";
import { cohortLabel, defaultPeriod, SHADES, shadeClass } from "./cohorts";

describe("defaultPeriod", () => {
  const over = (days: number) =>
    defaultPeriod({
      from: "2026-01-01T00:00:00.000Z",
      to: new Date(Date.UTC(2026, 0, 1 + days)).toISOString(),
    });

  it("grows with the range", () => {
    expect([1, 7, 30, 90, 365].map(over)).toEqual([
      "day",
      "day",
      "week",
      "week",
      "month",
    ]);
  });

  it("counts calendar days when the clock changes", () => {
    // October 25 to November 7 in New York: 14 days and an hour.
    expect(
      defaultPeriod({
        from: "2026-10-25T04:00:00.000Z",
        to: "2026-11-08T05:00:00.000Z",
      }),
    ).toBe("day");
  });
});

describe("cohortLabel", () => {
  it("prints the calendar date whatever the browser's timezone", () => {
    expect(cohortLabel("day", "2026-12-01")).toBe("Tue, Dec 1");
    expect(cohortLabel("month", "2026-12-01")).toBe("Dec 2026");
    // Monday to Sunday, across a month end. Intl puts thin spaces around the dash.
    expect(cohortLabel("week", "2026-11-30")).toMatch(/^Nov 30\s–\sDec 6$/);
  });
});

describe("shadeClass", () => {
  it("gives a share on a boundary the higher step, and zero none", () => {
    expect(shadeClass(0)).not.toContain("bg-");
    expect(shadeClass(0.001)).toBe(SHADES[0].className);
    expect(shadeClass(0.1)).toBe(SHADES[1].className);
    expect(shadeClass(0.6)).toBe(SHADES[4].className);
    expect(shadeClass(1)).toBe(SHADES[4].className);
  });
});
