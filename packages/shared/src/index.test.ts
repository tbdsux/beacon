import { describe, expect, it } from "vitest";
import { isPublicIp, webhookUrlIssue } from "./index";

describe("isPublicIp", () => {
  it("rejects private, local and reserved ranges", () => {
    for (const ip of [
      "0.0.0.0",
      "10.1.2.3",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "::ffff:7f00:1",
      "fe80::1",
      "fd00:ec2::254",
      "ff02::1",
      "64:ff9b::7f00:1",
      "::ffff:127.0.0.1",
      "::ffff:8.8.8.8",
      "::7f00:1", // IPv4-compatible
      "::ffff:0:7f00:1", // SIIT
      "2002:a9fe:a9fe::1", // 6to4
      "2001::1", // Teredo
      "2001:0:4136:e378::1", // Teredo
      "2001:db8::1",
      "192.0.0.8",
      "192.0.2.1",
      "192.88.99.1",
      "198.51.100.1",
      "203.0.113.1",
    ]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
  });

  it("accepts public unicast", () => {
    for (const ip of [
      "1.1.1.1",
      "172.32.0.1",
      "100.128.0.1",
      "8.8.8.8",
      "2606:4700::1111",
      "2001:4860:4860::8888",
    ]) {
      expect(isPublicIp(ip), ip).toBe(true);
    }
  });
});

describe("webhookUrlIssue", () => {
  it("accepts public https URLs", () => {
    expect(webhookUrlIssue("https://hooks.slack.com/services/x")).toBeNull();
    expect(webhookUrlIssue("https://1.1.1.1/hook")).toBeNull();
  });

  it("rejects other schemes, credentials and internal hosts", () => {
    for (const url of [
      "not a url",
      "http://example.com/hook",
      "ftp://example.com/",
      "https://user:pass@example.com/",
      "https://localhost/",
      "https://api.localhost/",
      "https://clickhouse:8123/",
      "https://clickhouse.:8123/",
      "https://printer.local../",
      "https://printer.local/",
      "https://2130706433/",
      "https://0x7f.1/",
      "https://[::1]/",
      "https://[::ffff:169.254.169.254]/",
      "https://169.254.169.254/latest/meta-data",
    ]) {
      expect(webhookUrlIssue(url), url).not.toBeNull();
    }
  });
});
