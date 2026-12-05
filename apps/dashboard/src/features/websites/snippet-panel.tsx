import beaconTypes from "@beacon/tracker/beacon.d.ts?raw";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyBlock } from "./copy-block";

interface SnippetWebsite {
  id: string;
  domain: string;
  trackOutbound: boolean;
  trackDownloads: boolean;
  trackWebVitals: boolean;
  tracker: { prefix: string; scriptName: string; eventPath: string };
}

export function SnippetPanel({ website }: { website: SnippetWebsite }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const base = `${origin}${website.tracker.prefix}`;
  const attrs = [
    `data-website-id="${website.id}"`,
    website.trackOutbound && 'data-outbound="true"',
    website.trackDownloads && 'data-downloads="true"',
    website.trackWebVitals && 'data-web-vitals="true"',
  ].filter(Boolean);
  const script = `<script defer src="${base}/${website.tracker.scriptName}"\n  ${attrs.join("\n  ")}></script>`;
  const queue = `<script>window.beacon=window.beacon||{q:[],track(...a){this.q.push(["track",...a])},identify(...a){this.q.push(["identify",...a])},page(...a){this.q.push(["page",...a])}}</script>`;
  const serverEvent = `await fetch("${base}/${website.tracker.eventPath}", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.BEACON_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    website: "${website.id}",
    type: "event",
    name: "purchase",
    props: { amount: 49 },
    // Optional: forward the end user's IP and user agent for visitor attribution.
    ip: req.ip,
    user_agent: req.headers["user-agent"],
  }),
});`;
  const curl = `curl -X POST "${base}/${website.tracker.eventPath}" \\
  -H "Authorization: Bearer $BEACON_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"website":"${website.id}","type":"event","name":"purchase","props":{"amount":49}}'`;
  const annotate = `curl -X POST "${origin}/api/v1/annotations" \\
  -H "Authorization: Bearer $BEACON_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"websiteId":"${website.id}","title":"Deploy '"$GITHUB_SHA"'","category":"deploy"}'`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tracking code</CardTitle>
        <CardDescription>
          Paste the script into the{" "}
          <code className="font-mono">&lt;head&gt;</code> of every page. No
          cookies, no npm install.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="script">
          <TabsList className="flex-wrap">
            <TabsTrigger value="script">Script</TabsTrigger>
            <TabsTrigger value="events">Custom events</TabsTrigger>
            <TabsTrigger value="types">TypeScript</TabsTrigger>
            <TabsTrigger value="server">Server & CI</TabsTrigger>
          </TabsList>
          <TabsContent value="script" className="grid gap-3 pt-2">
            <CopyBlock label="script tag" code={script} />
            <p className="text-muted-foreground text-sm">
              Optional: add this before the script so{" "}
              <code className="font-mono">beacon.track()</code>,{" "}
              <code className="font-mono">identify()</code> and{" "}
              <code className="font-mono">page()</code> calls made before it
              loads are queued.
            </p>
            <CopyBlock label="queue stub" code={queue} />
            <p className="text-muted-foreground text-sm">
              Exclude your own visits: open{" "}
              <a
                className="text-brand font-mono underline"
                href={`https://${website.domain}/#beacon-ignore=true`}
                target="_blank"
                rel="noreferrer"
              >
                https://{website.domain}/#beacon-ignore=true
              </a>{" "}
              once in each browser you use (
              <code className="font-mono">#beacon-ignore=false</code> undoes
              it).
            </p>
          </TabsContent>
          <TabsContent value="events" className="grid gap-3 pt-2">
            <CopyBlock
              label="JavaScript API"
              code={`window.beacon.track("signup_clicked", { plan: "pro" });\nwindow.beacon.identify("user_123", { plan: "pro" }); // opt-in, logged-in apps only\nwindow.beacon.page("/virtual/path");`}
            />
            <CopyBlock
              label="HTML attributes"
              code={`<button data-beacon-event="signup_clicked" data-beacon-prop-plan="pro">\n  Sign up\n</button>`}
            />
          </TabsContent>
          <TabsContent value="types" className="grid gap-3 pt-2">
            <p className="text-muted-foreground text-sm">
              Save as <code className="font-mono">beacon.d.ts</code> for
              autocomplete on <code className="font-mono">window.beacon</code>.
            </p>
            <CopyBlock label="beacon.d.ts" code={beaconTypes} />
          </TabsContent>
          <TabsContent value="server" className="grid gap-3 pt-2">
            <p className="text-muted-foreground text-sm">
              Server-side events and deploy markers need an API key from
              Settings → API keys.
            </p>
            <CopyBlock label="fetch example" code={serverEvent} />
            <CopyBlock label="curl example" code={curl} />
            <CopyBlock label="deploy annotation" code={annotate} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
