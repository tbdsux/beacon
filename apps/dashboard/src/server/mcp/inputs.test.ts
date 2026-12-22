import { describe, expect, it } from "vitest";
import { localTime, shift, toQuery } from "./inputs";

const id = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const berlin = { id, timezone: "Europe/Berlin" };
// Friday 18 December, 00:30 in Berlin and still Thursday in UTC.
const now = Date.UTC(2026, 11, 17, 23, 30);
const period = (
  args: Parameters<typeof toQuery>[1],
  website = berlin,
  at = now,
) => {
  const { from, toExclusive } = toQuery(website, args, at).period;

  return [from, toExclusive];
};

describe("toQuery", () => {
  it("reads relative ranges in the website's timezone", () => {
    expect(period({ range: "today" })).toEqual([
      "2026-12-18T00:00:00+01:00",
      "2026-12-19T00:00:00+01:00",
    ]);
    expect(period({ range: "yesterday" })).toEqual([
      "2026-12-17T00:00:00+01:00",
      "2026-12-18T00:00:00+01:00",
    ]);
    expect(period({})).toEqual(period({ range: "7d" }));
    expect(period({ range: "7d" })[0]).toBe("2026-12-12T00:00:00+01:00");
  });

  it("includes the whole of a to date", () => {
    expect(period({ from: "2026-12-15", to: "2026-12-15" })).toEqual([
      "2026-12-15T00:00:00+01:00",
      "2026-12-16T00:00:00+01:00",
    ]);
    // Without to, a date runs through today.
    expect(period({ from: "2026-12-15" })[1]).toBe("2026-12-19T00:00:00+01:00");
  });

  it("reads datetimes on the website's clock unless they carry an offset", () => {
    expect(
      period({ from: "2026-12-15T09:00", to: "2026-12-15T12:30" }),
    ).toEqual(["2026-12-15T09:00:00+01:00", "2026-12-15T12:30:00+01:00"]);
    expect(
      period({ from: "2026-12-15T09:00Z", to: "2026-12-15T09:00-05:00" }),
    ).toEqual(["2026-12-15T10:00:00+01:00", "2026-12-15T15:00:00+01:00"]);
  });

  it("covers 23 and 25 hour days", () => {
    // Clocks in Berlin went forward on 29 March and back on 25 October 2026.
    expect(period({ from: "2026-03-29", to: "2026-03-29" })).toEqual([
      "2026-03-29T00:00:00+01:00",
      "2026-03-30T00:00:00+02:00",
    ]);
    expect(period({ from: "2026-10-25", to: "2026-10-25" })).toEqual([
      "2026-10-25T00:00:00+02:00",
      "2026-10-26T00:00:00+01:00",
    ]);
  });

  it("says whether the period is over", () => {
    expect(toQuery(berlin, { range: "today" }, now).period.complete).toBe(
      false,
    );
    expect(toQuery(berlin, { range: "yesterday" }, now).period.complete).toBe(
      true,
    );
  });

  it("compares with the period right before", () => {
    const { previous } = toQuery(
      berlin,
      { from: "2026-12-15", to: "2026-12-16" },
      now,
    );

    expect(previous).toEqual({
      from: "2026-12-12T23:00:00.000Z",
      to: "2026-12-14T23:00:00.000Z",
    });
  });

  it.each([
    [{ range: "7d", from: "2026-12-15" }, /either range, or from and to/],
    [{ to: "2026-12-15" }, /needs a from/],
    [{ from: "2026-12-15", to: "2026-12-14" }, /must be after/],
    [{ from: "2026-02-30" }, /must be a date like/],
    [{ from: "15/12/2026" }, /must be a date like/],
    [{ from: "2024-01-01" }, /at most 400 days/],
  ] as const)("refuses %o", (args, message) => {
    expect(() => toQuery(berlin, args, now)).toThrow(message);
  });

  it("turns filters into the dashboard's shape, one per field", () => {
    const path = {
      field: "path" as const,
      op: "contains" as const,
      values: ["/blog"],
    };
    const plan = {
      field: "prop:plan" as const,
      op: "is" as const,
      values: ["pro"],
    };

    expect(
      toQuery(berlin, { filters: [path, plan] }, now).query.filters,
    ).toEqual({
      path: { op: "contains", values: ["/blog"] },
      "prop:plan": { op: "is", values: ["pro"] },
    });
    expect(() => toQuery(berlin, { filters: [path, path] }, now)).toThrow(
      /one filter per field/,
    );
  });
});

describe("shift", () => {
  it("keeps the wall clock across a clock change", () => {
    const { range } = toQuery(
      berlin,
      { from: "2026-03-31", to: "2026-03-31" },
      now,
    );
    const earlier = shift(range, 7, "Europe/Berlin");

    expect(localTime(Date.parse(earlier.from), "Europe/Berlin")).toBe(
      "2026-03-24T00:00:00+01:00",
    );
    expect(localTime(Date.parse(earlier.to), "Europe/Berlin")).toBe(
      "2026-03-25T00:00:00+01:00",
    );
  });
});

describe("localTime", () => {
  it("writes negative and half-hour offsets", () => {
    const at = Date.UTC(2026, 11, 15, 12);

    expect(localTime(at, "America/St_Johns")).toBe("2026-12-15T08:30:00-03:30");
    expect(localTime(at, "Asia/Kolkata")).toBe("2026-12-15T17:30:00+05:30");
    expect(localTime(at, "UTC")).toBe("2026-12-15T12:00:00+00:00");
  });
});
