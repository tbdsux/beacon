import { describe, expect, it } from "vitest";
import {
  countryLabel,
  delta,
  formatDuration,
  formatMoney,
  formatNumber,
  formatPercent,
} from "./format";

describe("format", () => {
  it("formats analytics values", () => {
    expect(formatNumber(1234)).toBe("1,234");
    expect(formatNumber(12_345)).toBe("12.3K");
    expect(formatPercent(0.4567)).toBe("46%");
    expect(formatPercent(0.0123)).toBe("1.2%");
    expect(formatDuration(42)).toBe("42s");
    expect(formatDuration(125)).toBe("2m 05s");
    expect(formatDuration(3720)).toBe("1h 2m");
    expect(delta(150, 100)).toBe(0.5);
    expect(delta(5, 0)).toBeNull();
    // More refunds than sales before: getting back above zero is an increase.
    expect(delta(50, -100)).toBe(1.5);
    expect(formatMoney(1234.5, "EUR")).toBe("€1,234.50");
    expect(formatMoney(-1200, "JPY")).toBe("-¥1,200");
    expect(countryLabel("DE")).toBe("🇩🇪 Germany");
    expect(countryLabel("")).toBe("Unknown");
  });
});
