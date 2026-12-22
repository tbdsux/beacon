import { useSyncExternalStore } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyBlock } from "@/features/websites/copy-block";

const json = (value: unknown) => JSON.stringify(value, null, 2);

/** Ready-to-paste MCP client config, with `apiKey` filled in while the full key is on screen. */
export function McpSetup({ apiKey = "YOUR_API_KEY" }: { apiKey?: string }) {
  // Empty on the server and while hydrating, so both render the same text.
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const url = `${origin}/api/mcp`;
  const headers = { Authorization: `Bearer ${apiKey}` };
  const clients = [
    {
      name: "Claude Code",
      help: "Run this in a terminal.",
      language: "bash",
      code: `claude mcp add --transport http beacon "${url}" --header "Authorization: Bearer ${apiKey}"`,
    },
    {
      name: "Cursor",
      help: (
        <>
          Add this to <code className="font-mono">~/.cursor/mcp.json</code>.
        </>
      ),
      language: "json",
      code: json({ mcpServers: { beacon: { url, headers } } }),
    },
    {
      name: "VS Code",
      help: (
        <>
          For Copilot in VS Code and the Copilot CLI: add this to{" "}
          <code className="font-mono">~/.copilot/mcp-config.json</code>.
        </>
      ),
      language: "json",
      code: json({
        mcpServers: { beacon: { type: "http", url, headers, tools: ["*"] } },
      }),
    },
    {
      name: "Codex",
      help: (
        <>
          Add this to <code className="font-mono">~/.codex/config.toml</code>,
          and start Codex with the key in the{" "}
          <code className="font-mono">BEACON_API_KEY</code> environment
          variable.
        </>
      ),
      language: "toml",
      code: `[mcp_servers.beacon]\nurl = "${url}"\nbearer_token_env_var = "BEACON_API_KEY"`,
    },
    {
      name: "Other",
      help: (
        <>
          Any client that supports Streamable HTTP: use this URL, and send the
          key in an <code className="font-mono">Authorization: Bearer</code>{" "}
          header.
        </>
      ),
      language: "",
      code: url,
    },
  ];

  return (
    <Tabs defaultValue="Claude Code" className="min-w-0">
      <TabsList className="flex-wrap group-data-horizontal/tabs:h-auto">
        {clients.map(({ name }) => (
          <TabsTrigger key={name} value={name}>
            {name}
          </TabsTrigger>
        ))}
      </TabsList>
      {clients.map(({ name, help, language, code }) => (
        <TabsContent key={name} value={name} className="grid gap-3 pt-2">
          <p className="text-muted-foreground text-sm">{help}</p>
          <CopyBlock
            label={name === "Other" ? "MCP URL" : `${name} setup`}
            code={code}
            language={language}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}
