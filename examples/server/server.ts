// Server-side events with `@tbdhdev/beacon-sdk/server` on plain `node:http`: no framework, no browser
// JavaScript. Each form posts to the server, which sends the event with an API key.
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createBeaconServer } from "@tbdhdev/beacon-sdk/server";

const PORT = 3012;
const PLANS = new Set(["free", "pro"]);
const apiKey = process.env.BEACON_API_KEY ?? "";
const beacon = createBeaconServer({
  websiteId: "00000000-0000-4000-8000-00000000beac",
  endpoint: "http://localhost:8080/x/e",
  apiKey,
});

// The end user's request details, so the event lands on their visit, browser and OS.
const context = (req: IncomingMessage) => ({
  url: new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? `localhost:${PORT}`}`,
  ).href,
  // Behind a reverse proxy, use the client IP header it sets instead.
  ip: req.socket.remoteAddress,
  userAgent: req.headers["user-agent"],
  distinctId: "demo_user",
});

async function readForm(req: IncomingMessage) {
  let body = "";

  for await (const chunk of req) {
    body += String(chunk);

    if (body.length > 10_000) {
      throw new RangeError("Form too large");
    }
  }

  return new URLSearchParams(body);
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const page = (message: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Beacon × Node server</title>
  </head>
  <body>
    <h1>Node server (server-side events)</h1>
    <p>These forms send events from the server with an API key. The page loads no tracker.</p>
    ${apiKey ? "" : "<p><strong>BEACON_API_KEY is not set.</strong> See examples/README.md.</p>"}
    ${message ? `<p><output>${escapeHtml(message)}</output></p>` : ""}
    <form method="post" action="/signup">
      <select name="plan">
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      <button>Sign up (identify + track)</button>
    </form>
    <form method="post" action="/purchase">
      <input name="amount" type="number" min="1" value="49" />
      <button>Buy (track)</button>
    </form>
  </body>
</html>`;

// Returns the status message for the page, or an HTTP error for a bad request.
async function handle(req: IncomingMessage, pathname: string) {
  if (pathname === "/signup") {
    const plan = (await readForm(req)).get("plan") ?? "";

    if (!PLANS.has(plan)) {
      return 400;
    }

    await beacon.identify("demo_user", { plan }, context(req));
    await beacon.track("signup", { plan }, context(req));

    return `Sent identify and signup (${plan}).`;
  }

  const amount = Number((await readForm(req)).get("amount"));

  if (!(amount > 0 && amount <= 1_000_000)) {
    return 400;
  }

  await beacon.track("purchase", { amount, currency: "USD" }, context(req));

  return `Sent purchase ($${amount}).`;
}

async function respond(req: IncomingMessage, res: ServerResponse) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  const isForm =
    req.method === "POST" && ["/signup", "/purchase"].includes(pathname);

  if (pathname !== "/" && !isForm) {
    res.writeHead(404).end("Not found");

    return;
  }

  let message: string;

  try {
    const result = isForm ? await handle(req, pathname) : "";

    if (typeof result === "number") {
      res.writeHead(result).end("Bad request");

      return;
    }

    message = result;
  } catch (error) {
    message = `Not sent: ${(error as Error).message}`;
  }

  res
    .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    .end(page(message));
}

createServer((req, res) => void respond(req, res)).listen(
  PORT,
  "localhost",
  () => {
    console.log(`Server example on http://localhost:${PORT}`);
  },
);
