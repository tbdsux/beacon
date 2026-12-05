import { UnrecoverableError } from "bullmq";
import { describe, expect, it, vi } from "vitest";
import { postWebhook, webhookBody } from "./webhook";

// Every name resolves to one public and one private address (DNS rebinding, split answers).
vi.mock("node:dns", () => ({
  lookup: (
    _host: string,
    _options: unknown,
    callback: (
      err: null,
      addresses: { address: string; family: number }[],
    ) => void,
  ) =>
    callback(null, [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]),
}));

describe("webhookBody", () => {
  it("shapes payloads per service", () => {
    expect(webhookBody("discord", "Spike", "3x traffic")).toEqual({
      content: "**Spike**\n3x traffic",
      allowed_mentions: { parse: [] },
    });
    expect(webhookBody("slack", "Spike", "3x traffic")).toEqual({
      text: "*Spike*\n3x traffic",
    });
    expect(webhookBody(undefined, "Spike", "3x")).toEqual({
      title: "Spike",
      message: "3x",
      source: "beacon",
    });
  });

  it("escapes Slack control sequences", () => {
    expect(webhookBody("slack", "a & b", "<!channel> <https://x|y>")).toEqual({
      text: "*a &amp; b*\n&lt;!channel&gt; &lt;https://x|y&gt;",
    });
  });
});

describe("postWebhook", () => {
  const send = (target: string) => postWebhook({ target }, "t", "m");

  it("rejects private targets without retries", async () => {
    for (const target of [
      "https://127.0.0.1:9/",
      "https://[::1]:9/",
      "https://[64:ff9b::7f00:1]:9/",
      "https://2130706433:9/",
      "https://localhost:9/",
    ]) {
      await expect(send(target), target).rejects.toThrow(UnrecoverableError);
    }
  });

  it("rejects a name with any private address, checked at connect time", async () => {
    await expect(send("https://hooks.example.com/")).rejects.toThrow(
      /resolves to a private address/,
    );
  });

  it("rejects malformed, plain-http and credentialed URLs without retries", async () => {
    for (const target of [
      "not a url",
      "file:///etc/passwd",
      "http://hooks.example.com/",
      "https://user:pass@hooks.example.com/",
    ]) {
      await expect(send(target), target).rejects.toThrow(UnrecoverableError);
    }
  });
});
