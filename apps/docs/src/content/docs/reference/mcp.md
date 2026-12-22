---
title: AI agents (MCP)
description: Let an AI assistant answer questions from your analytics over the Model Context Protocol.
---

Beacon has a built-in [MCP](https://modelcontextprotocol.io) server. Connect an AI assistant to it
and ask questions such as "why did traffic drop on Tuesday?" or "which campaign brought the most
signups last month?". The assistant reads your numbers with the same queries as the dashboard. It
can't change anything.

The endpoint is `/api/mcp` on your Beacon URL. There is nothing to install or turn on.

## Connect

1. Create an [API key](/admin/api-keys/) with the `read:stats` scope. Pick one website to keep the
   assistant to it, or **All my websites** for every website you can access.
2. Copy the setup for your assistant. **Connect an AI agent** in the dialog that shows the new key
   already has your address and key filled in. The same block stays on the **API keys** page, with
   `YOUR_API_KEY` in place of the key.
3. Ask something, such as "list my websites in Beacon".

### Claude Code

```bash
claude mcp add --transport http beacon "https://beacon.example.com/api/mcp" --header "Authorization: Bearer YOUR_API_KEY"
```

### Cursor

In `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "beacon": {
      "url": "https://beacon.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_API_KEY"
      }
    }
  }
}
```

### VS Code and Copilot CLI

In `~/.copilot/mcp-config.json`:

```json
{
  "mcpServers": {
    "beacon": {
      "type": "http",
      "url": "https://beacon.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_API_KEY"
      },
      "tools": ["*"]
    }
  }
}
```

### Codex

In `~/.codex/config.toml`. Codex reads the key from the environment variable you name, so set
`BEACON_API_KEY` before you start it:

```toml
[mcp_servers.beacon]
url = "https://beacon.example.com/api/mcp"
bearer_token_env_var = "BEACON_API_KEY"
```

### Other clients

Any client that supports Streamable HTTP works. Give it the URL, and have it send the key in an
`Authorization: Bearer` header. Beacon has no OAuth sign-in, so clients that only offer that can't
connect.

Assistants that run in the cloud, such as connectors on claude.ai, connect from their provider's
servers. They need a Beacon that is reachable from the internet over HTTPS.

## Tools

| Tool                   | What it returns                                                                                                               |
| :--------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `list_websites`        | The websites the key can read, with their IDs and timezones.                                                                  |
| `get_overview`         | Pageviews, visitors, visits, bounce rate and visit length, and the change since the period before or the same days last week. |
| `get_timeseries`       | Pageviews and visitors per hour, day or month.                                                                                |
| `get_breakdown`        | The top pages, referrers, channels, campaigns, countries, devices, custom events and more.                                    |
| `get_event_properties` | The properties sent with one custom event, and how often each value was sent.                                                 |
| `get_web_vitals`       | LCP, INP, CLS and TTFB, for the website and per page.                                                                         |
| `list_funnels`         | The website's saved funnels.                                                                                                  |
| `evaluate_funnel`      | How many visitors reached each step of a funnel.                                                                              |
| `list_annotations`     | Deploys and other markers on the chart.                                                                                       |
| `get_realtime`         | Visitors and top pages of the last 5 minutes.                                                                                 |

Periods can be relative, such as `today` or `30d`, or exact dates and times. Both are read in the
website's timezone, and one query covers at most 400 days. Most tools take the dashboard's
[filters](/dashboard/overview/), including custom event properties. Long lists are cut short, and
the result says so.

[Imported history](/dashboard/imports/) is not included. When the dashboard adds imported days to a
period, the result names the days that are missing. Goals, revenue, errors, journeys, retention and
search keywords have no tools yet.

## Security and privacy

- **Access:** the assistant sees only the websites its key covers, and only while the key's owner
  can access them. Revoke the key to cut it off at once.
- **Your data leaves Beacon:** what the assistant reads goes to whoever runs its model. Beacon
  stores no IP addresses, but page URLs and event properties can hold personal data if your website
  sends it.
- **Text from visitors:** anyone can send your website a visit with a made-up page title, referrer
  or event name, and that text can be written to look like instructions. Beacon labels it as
  untrusted data, which helps but is no guarantee. Take care with an assistant that can also run
  commands or send messages without asking you.

## Limits and errors

A key can make 120 requests a minute, shared with the [HTTP API](/reference/http-api/).

| Status | Meaning                                                                                   |
| :----- | :---------------------------------------------------------------------------------------- |
| `401`  | Missing, unknown or expired key.                                                          |
| `403`  | The key lacks the `read:stats` scope, or the request came from a page on another website. |
| `405`  | Only `POST` is supported.                                                                 |
| `413`  | The request is over 1 MB.                                                                 |
| `429`  | Too many requests with this key. Try again in a minute.                                   |

A wrong tool argument is not an HTTP error: the tool's result says what to fix, so the assistant
can try again.

If a login page from another product, such as Cloudflare Access, sits in front of the dashboard, it
also stops assistants. Let `/api/mcp` through: Beacon checks the key itself.

To check the endpoint without an assistant, list its tools with the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector --cli --transport http \
  --server-url "https://beacon.example.com/api/mcp" \
  --header "Authorization: Bearer YOUR_API_KEY" \
  --method tools/list
```
