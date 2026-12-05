import { describe, expect, it } from "vitest";
import { defaultWebsiteInput, websiteInputSchema } from "./websites";

const base = { ...defaultWebsiteInput, name: "Blog", domain: "example.com" };

describe("websiteInputSchema lists", () => {
  it("drops blank lines left by the list editor before validating", () => {
    const parsed = websiteInputSchema.parse({
      ...base,
      allowedHostnames: ["https://Shop.Example.com/cart", "  ", ""],
      excludedPaths: [" /admin/* ", ""],
      excludedIps: [""],
    });

    expect(parsed.allowedHostnames).toEqual(["shop.example.com"]);
    expect(parsed.excludedPaths).toEqual(["/admin/*"]);
    expect(parsed.excludedIps).toEqual([]);
  });

  it("drops the port, since ingest compares port-less hostnames", () => {
    const parsed = websiteInputSchema.parse({
      ...base,
      domain: "localhost:5173",
      allowedHostnames: ["https://localhost:5173/"],
    });

    expect(parsed.domain).toBe("localhost");
    expect(parsed.allowedHostnames).toEqual(["localhost"]);
  });

  it("reports a bad entry on the list itself", () => {
    const result = websiteInputSchema.safeParse({
      ...base,
      excludedIps: ["", "10.0.0.0/8", "999.999.999.999/999"],
    });

    expect(result.error?.issues).toMatchObject([
      {
        path: ["excludedIps"],
        message: "999.999.999.999/999: Enter an IP or CIDR range",
      },
    ]);
  });

  it("accepts only real IPs and CIDR prefixes", () => {
    const ips = (excludedIps: string[]) =>
      websiteInputSchema.safeParse({ ...base, excludedIps }).success;

    expect(ips(["203.0.113.7", "10.0.0.0/8", "::1", "2001:db8::/32"])).toBe(
      true,
    );

    for (const bad of ["1.2.3.4/33", "256.1.1.1", "2001:db8::/129", "10.0"]) {
      expect(ips([bad])).toBe(false);
    }
  });
});
