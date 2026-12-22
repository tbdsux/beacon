import { describe, expect, it } from "vitest";
import { describeMetricAlert, formatAlertValue } from "./alert-metrics";

describe("formatAlertValue", () => {
  it("writes each metric in its unit", () => {
    expect(formatAlertValue("goalConversionRate", 1.4286)).toBe("1.43%");
    expect(formatAlertValue("LCP", 2600.4)).toBe("2,600 ms");
    expect(formatAlertValue("CLS", 0.1234)).toBe("0.1234");
    expect(formatAlertValue("avgDuration", 61.52)).toBe("61.5 s");
    expect(formatAlertValue("revenue", 1250.5, "EUR")).toBe("EUR 1,250.50");
    expect(formatAlertValue("revenue", 1250, "JPY")).toBe("JPY 1,250");
  });
});

describe("describeMetricAlert", () => {
  it("names the goal, side and threshold", () => {
    expect(
      describeMetricAlert(
        { metric: "goalConversionRate", direction: "below", threshold: 2 },
        "Signup",
      ),
    ).toBe("Goal conversion rate for Signup below 2%");
  });
});
