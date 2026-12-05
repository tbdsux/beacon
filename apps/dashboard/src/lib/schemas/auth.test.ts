import { describe, expect, it } from "vitest";
import { loginInputSchema } from "./auth";

describe("loginInputSchema", () => {
  it("accepts a backup code pasted with surrounding whitespace", () => {
    const parsed = loginInputSchema.parse({
      email: "me@test.dev",
      password: "secret",
      totpCode: "  abcd-ef01-2345-6789\n",
    });

    expect(parsed.totpCode).toBe("abcd-ef01-2345-6789");
  });
});
