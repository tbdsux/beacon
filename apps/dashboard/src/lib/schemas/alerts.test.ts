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
