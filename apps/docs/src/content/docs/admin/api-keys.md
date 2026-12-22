---
title: API keys
description: Create keys for server-side events, deploy annotations, the stats API and AI agents.
---

API keys let servers, CI and AI agents talk to Beacon. Every user manages their own under
**API keys** in the sidebar.

![The API keys page with two keys, their scopes, last use and expiry.](../../../assets/screenshots/api-keys.png)

## Creating a key

Click **Create API key**.

![The Create API key dialog with name, website, scope checkboxes and expiry.](../../../assets/screenshots/api-key-dialog.png)

- **Name:** where the key is used, such as "Production server".
- **Website:** one website, or all the websites you can access.
- **Scopes:** what the key can do.
- **Expires:** after 30 days, 90 days, a year, or never.

| Scope               | Allows                                                                                   |
| :------------------ | :--------------------------------------------------------------------------------------- |
| `read:stats`        | [AI agents](/reference/mcp/), and [`GET /api/v1/stats`](/reference/http-api/#get-stats). |
| `write:events`      | [Server-side events](/tracking/server/) and the first-party proxy.                       |
| `write:annotations` | `POST /api/v1/annotations`, for deploy markers from CI.                                  |

The full key is shown **once**, right after you create it, along with a ready-made
`BEACON_API_KEY=` line. For a `read:stats` key, the dialog also has ready-made setup for AI agents
with the key filled in. Store the key as a secret. Afterwards Beacon only shows its first
characters.

Keys are for servers, CI and AI agents. Never put one in browser code.

## Using a key

Send it as a bearer token:

```bash
curl "https://beacon.example.com/api/v1/stats?websiteId=your-website-uuid" \
  -H "Authorization: Bearer bcn_…"
```

To connect an AI assistant, copy its setup from **Connect an AI agent** on the same page. See
[AI agents (MCP)](/reference/mcp/).

**Revoke** stops a key working immediately. **Last used** shows when each key was last
accepted.
