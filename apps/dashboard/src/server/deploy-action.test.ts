import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { annotationInputSchema } from "@/lib/schemas/annotations";

const SCRIPT = resolve(
  import.meta.dirname,
  "../../../../actions/deploy/annotate.sh",
);
const KEY = "bcn_test-key_123";
const WEBSITE_ID = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const dir = mkdtempSync(join(tmpdir(), "beacon-action-"));

let server: Server;
let answer: [status: number, body: string];
let requests: { url?: string; authorization?: string; body: unknown }[];

/** Runs the script the way action.yml does: every input is an environment variable. */
function run(env: Record<string, string> = {}, event: object = {}) {
  const eventPath = join(dir, "event.json");

  writeFileSync(eventPath, JSON.stringify(event));

  return new Promise<{ code: number | null; output: string }>((done) => {
    const child = spawn("bash", [SCRIPT], {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        GITHUB_SHA: "0123456789abcdef0123456789abcdef01234567",
        GITHUB_EVENT_PATH: eventPath,
        BEACON_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
        BEACON_API_KEY: KEY,
        BEACON_WEBSITE_ID: WEBSITE_ID,
        ...env,
      },
    });
    let output = "";

    child.stdout.on("data", (chunk) => (output += String(chunk)));
    child.stderr.on("data", (chunk) => (output += String(chunk)));
    child.on("close", (code) => done({ code, output }));
  });
}

describe("deploy action", () => {
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";

      req.on("data", (chunk) => (body += String(chunk)));
      req.on("end", () => {
        requests.push({
          url: req.url,
          authorization: req.headers.authorization,
          body: JSON.parse(body),
        });
        res.writeHead(answer[0], { location: "/elsewhere" }).end(answer[1]);
      });
    });
    await new Promise<void>((done) =>
      server.listen(0, "127.0.0.1", () => done()),
    );
  });

  afterAll(() => server.close());

  beforeEach(() => {
    requests = [];
    answer = [201, "{}"];
  });

  it("names the deploy after the commit", async () => {
    const { code, output } = await run(
      {},
      { head_commit: { message: 'Fix "checkout" `id` $(id)\n\nLong text' } },
    );

    expect({ code, output }).toEqual({
      code: 0,
      output: "Marked the deploy in Beacon.\n",
    });
    expect(requests).toEqual([
      {
        url: "/api/v1/annotations",
        authorization: `Bearer ${KEY}`,
        body: {
          websiteId: WEBSITE_ID,
          title: "0123456",
          description: 'Fix "checkout" `id` $(id)',
          category: "deploy",
        },
      },
    ]);
    expect(annotationInputSchema.safeParse(requests[0]?.body).success).toBe(
      true,
    );
  });

  it("names the commit a workflow_run event is about", async () => {
    await run(
      {},
      {
        workflow_run: {
          head_sha: "fedcba9876543210",
          head_commit: { message: "Ship it" },
        },
      },
    );
    expect(requests[0]?.body).toMatchObject({
      title: "fedcba9",
      description: "Ship it",
    });
  });

  it("sends the inputs as they are, clipped to what the API accepts", async () => {
    await run({
      BEACON_TITLE: 'v2.4.0 "$(id)"',
      BEACON_DESCRIPTION: "🚀".repeat(1500),
    });

    const body = annotationInputSchema.parse(requests[0]?.body);

    expect(body.title).toBe('v2.4.0 "$(id)"');
    expect(body.description).toBe("🚀".repeat(1000));
  });

  it("fails with the API's reason, never the key", async () => {
    answer = [403, JSON.stringify({ error: "no\n::warning::scope" })];

    const { code, output } = await run();

    expect(code).toBe(1);
    expect(output).toBe(
      "::error title=Beacon deploy::Beacon answered 403: no::warning::scope.\n",
    );
  });

  it("does not follow a redirect with the key", async () => {
    answer = [301, "<html>"];

    const { code, output } = await run();

    expect(code).toBe(1);
    expect(output).toContain("Beacon answered 301.");
    expect(requests).toHaveLength(1);
  });

  it("rejects bad inputs before sending anything", async () => {
    const bad: Record<string, string>[] = [
      { BEACON_URL: "beacon.example.com" },
      { BEACON_API_KEY: "" },
      { BEACON_API_KEY: 'bcn_x"\nurl = "http://evil.test' },
      { BEACON_WEBSITE_ID: "" },
    ];

    for (const env of bad) {
      const { code, output } = await run(env);

      expect(code).toBe(1);
      expect(output).toContain("::error title=Beacon deploy::");
      expect(output).not.toContain("evil");
    }

    expect(requests).toHaveLength(0);
  });
});
