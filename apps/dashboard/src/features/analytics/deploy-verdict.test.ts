import type { VitalChange, VitalVerdict } from "@beacon/db-clickhouse";
import { describe, expect, it } from "vitest";
import { formatChange, formatSpan, headline } from "./deploy-verdict";

const change = (
  metric: string,
  verdict: VitalVerdict,
  before: number | null = 1000,
  after: number | null = 1500,
): VitalChange => ({
  metric,
  verdict,
  before,
  after,
  beforeSamples: 100,
  afterSamples: 100,
});

describe("headline", () => {
  it("leads with what got worse", () => {
    expect(
      headline(
        "v2",
        [
          change("CLS", "better"),
          change("INP", "worse"),
          change("LCP", "worse"),
        ],
        [],
      ),
    ).toEqual({
      text: "INP and LCP got worse after v2, while CLS got better",
      verdict: "worse",
    });
  });

  it("names a route that got worse when the site as a whole did not", () => {
    const routes = [{ ...change("LCP", "worse"), path: "/checkout" }];

    expect(headline("v2", [change("LCP", "same")], routes)).toEqual({
      text: "LCP got worse on /checkout after v2, but not overall",
      verdict: "worse",
    });
  });

  it("tells no change from no data", () => {
    expect(
      headline("v2", [change("LCP", "same"), change("INP", "insufficient")], [])
        .text,
    ).toBe("No clear change after v2");
    expect(headline("v2", [change("LCP", "insufficient")], []).text).toBe(
      "Not enough data to judge v2",
    );
    expect(headline("v2", [], []).verdict).toBe("insufficient");
  });
});

describe("formatChange", () => {
  it("shows a percentage, or the difference where that says little", () => {
    expect(formatChange(change("LCP", "worse"))).toBe("+50%");
    expect(formatChange(change("LCP", "better", 2000, 1500))).toBe("−25%");
    expect(formatChange(change("CLS", "worse", 0.05, 0.17))).toBe("+0.120");
    expect(formatChange(change("INP", "worse", 0, 80))).toBe("+80 ms");
  });

  it("shows no change from a few samples", () => {
    expect(formatChange(change("LCP", "insufficient"))).toBeNull();
    expect(formatChange(change("LCP", "insufficient", null))).toBeNull();
  });
});

describe("formatSpan", () => {
  it("uses the largest unit that keeps the number meaningful", () => {
    expect(formatSpan(7 * 86_400_000)).toBe("7 days");
    expect(formatSpan(26 * 3_600_000)).toBe("26 hours");
    expect(formatSpan(90 * 60_000)).toBe("90 minutes");
    expect(formatSpan(60_000)).toBe("1 minute");
    expect(formatSpan(0)).toBe("less than a minute");
  });
});
