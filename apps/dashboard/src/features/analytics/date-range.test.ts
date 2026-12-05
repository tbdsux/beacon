import { describe, expect, it } from "vitest";
import {
  resolveRange,
  safeTimeZone,
  startOfDayIn,
  todayIn,
} from "./date-range";

const iso = (...args: Parameters<typeof Date.UTC>) =>
  new Date(Date.UTC(...args)).toISOString();

describe("resolveRange", () => {
  const now = Date.UTC(2026, 11, 5, 14, 37);

  it("snaps rolling windows to the site's hours and days", () => {
    const { range: day, previous } = resolveRange("24h", {}, "UTC", now);

    expect(day).toEqual({
      from: iso(2026, 11, 4, 15),
      to: iso(2026, 11, 5, 15),
    });
    expect(previous).toEqual({
      from: iso(2026, 11, 3, 15),
      to: iso(2026, 11, 4, 15),
    });
    expect(
      resolveRange("24h", {}, "UTC", Date.UTC(2026, 11, 5, 14, 59)).range,
    ).toEqual(day);
    // 20:07 in Kolkata: the window ends at 21:00 local, a half-hour in UTC.
    expect(resolveRange("24h", {}, "Asia/Kolkata", now).range.to).toBe(
      iso(2026, 11, 5, 15, 30),
    );

    // 22:00 on Dec 4 in New York, though it is already Dec 5 in UTC.
    const week = resolveRange(
      "7d",
      {},
      "America/New_York",
      Date.UTC(2026, 11, 5, 3),
    );

    expect(week.range).toEqual({
      from: iso(2026, 10, 28, 5),
      to: iso(2026, 11, 5, 5),
    });
    expect(week.previous).toEqual({
      from: iso(2026, 10, 21, 5),
      to: iso(2026, 10, 28, 5),
    });
  });

  it("keeps both 24h windows on the same wall-clock hours across DST", () => {
    // 03:30 on Mar 9 in New York; spring-forward skipped 02:00 on Mar 8.
    const day = resolveRange(
      "24h",
      {},
      "America/New_York",
      Date.UTC(2026, 2, 9, 7, 30),
    );

    expect(day.range).toEqual({
      from: iso(2026, 2, 8, 8),
      to: iso(2026, 2, 9, 8),
    });
    // 04:00 EST on Mar 7, not 03:00.
    expect(day.previous).toEqual({
      from: iso(2026, 2, 7, 9),
      to: iso(2026, 2, 8, 8),
    });
  });

  it("keeps day edges on local midnight across DST", () => {
    const { range } = resolveRange(
      "7d",
      {},
      "Europe/Berlin",
      Date.UTC(2026, 2, 30, 12),
    );

    expect(range).toEqual({
      from: iso(2026, 2, 23, 23),
      to: iso(2026, 2, 30, 22),
    });
  });

  it("handles months and custom ranges", () => {
    const year = resolveRange("12mo", {}, "UTC", now);

    expect(year.range).toEqual({ from: iso(2026, 0, 1), to: iso(2027, 0, 1) });
    expect(year.previous).toEqual({
      from: iso(2025, 0, 1),
      to: iso(2026, 0, 1),
    });

    const custom = resolveRange(
      "custom",
      { from: "2026-11-01", to: "2026-11-03" },
      "UTC",
      now,
    );

    expect(custom.range).toEqual({
      from: iso(2026, 10, 1),
      to: iso(2026, 10, 4),
    });
    expect(custom.previous).toEqual({
      from: iso(2026, 9, 29),
      to: iso(2026, 10, 1),
    });
    expect(
      resolveRange(
        "custom",
        { from: "2026-11-03", to: "2026-11-01" },
        "UTC",
        now,
      ),
    ).toEqual(custom);
  });

  it("falls back to 7 days on missing or malformed custom bounds", () => {
    const week = resolveRange("7d", {}, "UTC", now);

    expect(resolveRange("custom", {}, "UTC", now)).toEqual(week);
    expect(
      resolveRange("custom", { from: "foo", to: "bar" }, "UTC", now),
    ).toEqual(week);
  });
});

describe("startOfDayIn", () => {
  it("finds local midnight, or the first instant when DST skips it", () => {
    expect(startOfDayIn("Europe/Berlin", 2026, 2, 29)).toBe(
      Date.UTC(2026, 2, 28, 23),
    );
    expect(startOfDayIn("Pacific/Auckland", 2026, 3, 5)).toBe(
      Date.UTC(2026, 3, 4, 11),
    );
    // Midnight does not exist on these days; the day starts at 01:00.
    expect(startOfDayIn("America/Santiago", 2026, 8, 6)).toBe(
      Date.UTC(2026, 8, 6, 4),
    );
    expect(startOfDayIn("Asia/Beirut", 2026, 2, 29)).toBe(
      Date.UTC(2026, 2, 28, 22),
    );
  });
});

describe("todayIn", () => {
  it("uses the site's calendar date", () => {
    const at = Date.UTC(2026, 11, 5, 12);

    expect(todayIn("UTC", at)).toBe("2026-12-05");
    expect(todayIn("Pacific/Kiritimati", at)).toBe("2026-12-06");
    expect(todayIn("Pacific/Pago_Pago", at)).toBe("2026-12-05");
    expect(todayIn("Pacific/Pago_Pago", Date.UTC(2026, 11, 5, 3))).toBe(
      "2026-12-04",
    );
  });
});

describe("safeTimeZone", () => {
  it("falls back to UTC for a zone this runtime doesn't know", () => {
    expect(safeTimeZone("Europe/Berlin")).toBe("Europe/Berlin");
    expect(safeTimeZone("Mars/Olympus_Mons")).toBe("UTC");
  });
});
