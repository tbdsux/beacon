import { lookup } from "node:dns";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { type AlertConfig, isPublicIp, webhookUrlIssue } from "@beacon/shared";
import { UnrecoverableError } from "bullmq";

/** dns.lookup that refuses private targets; it runs at connect time, so DNS rebinding cannot slip past it. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    const first = addresses?.[0];

    if (err || !first) {
      callback(err ?? new Error(`Cannot resolve ${hostname}`), "");

      return;
    }

    if (addresses.some((a) => !isPublicIp(a.address))) {
      callback(
        new UnrecoverableError(
          `Webhook host ${hostname} resolves to a private address`,
        ),
        "",
      );

      return;
    }

    if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, first.address, first.family);
    }
  });
};

/** Slack mrkdwn control characters; escaping stops `<!channel>` pings and link injection. */
function slackEscape(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Builds the JSON body each chat service expects. */
export function webhookBody(
  format: AlertConfig["format"],
  title: string,
  message: string,
): unknown {
  switch (format) {
    case "discord":
      // Titles and messages carry visitor-controlled text (paths, referrers): never ping anyone.
      return {
        content: `**${title}**\n${message}`.slice(0, 2000),
        allowed_mentions: { parse: [] },
      };
    case "slack":
      return { text: `*${slackEscape(title)}*\n${slackEscape(message)}` };
    case "telegram":
      // Put chat_id in the URL query string: https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>
      return { text: `${title}\n${message}` };
    default:
      return { title, message, source: "beacon" };
  }
}

/** Redirects are not followed, and every resolved address must be public. */
export async function postWebhook(
  config: AlertConfig,
  title: string,
  message: string,
): Promise<void> {
  // The save-time check again (https, no credentials, public IP literals: Node skips the lookup
  // hook for those), for rules saved before it existed.
  const issue = webhookUrlIssue(config.target);

  if (issue) {
    throw new UnrecoverableError(`Webhook URL rejected: ${issue}`);
  }

  const url = new URL(config.target);
  const body = JSON.stringify(webhookBody(config.format, title, message));
  const status = await new Promise<number>((resolve, reject) => {
    const req = request(
      url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
          "user-agent": "Beacon-Alerts",
        },
        lookup: publicLookup,
        agent: false,
        signal: AbortSignal.timeout(15_000),
      },
      (res) => {
        // Only the status matters; drop the body instead of reading whatever the target sends.
        res.destroy();
        resolve(res.statusCode ?? 0);
      },
    );

    req.on("error", reject);
    req.end(body);
  });

  if (status >= 200 && status < 300) {
    return;
  }

  // 3xx (never followed) and 4xx other than timeout/rate limit will fail the same way on retry.
  if (status < 500 && status !== 408 && status !== 429) {
    throw new UnrecoverableError(`Webhook responded ${status}`);
  }

  throw new Error(`Webhook responded ${status}`);
}
