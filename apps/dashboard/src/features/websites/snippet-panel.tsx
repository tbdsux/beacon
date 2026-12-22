import beaconTypes from "@beacon/tracker/beacon.d.ts?raw";
import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyBlock } from "./copy-block";

interface SnippetWebsite {
  id: string;
  domain: string;
  trackOutbound: boolean;
  trackDownloads: boolean;
  trackWebVitals: boolean;
  trackNotFound: boolean;
  trackForms: boolean;
  trackErrors: boolean;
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
    website.trackNotFound && 'data-not-found="true"',
    website.trackForms && 'data-forms="true"',
    website.trackErrors && 'data-errors="true"',
  ].filter(Boolean);
  const script = `<script defer src="${base}/${website.tracker.scriptName}"\n  ${attrs.join("\n  ")}></script>`;
  const endpoint = `${base}/${website.tracker.eventPath}`;
  const options = Object.entries({
    websiteId: website.id,
    endpoint,
    outbound: website.trackOutbound,
    downloads: website.trackDownloads,
    webVitals: website.trackWebVitals,
    notFound: website.trackNotFound,
    forms: website.trackForms,
    errors: website.trackErrors,
  }).filter(([, value]) => value);
  // The SDK options as an object literal whose closing brace sits at `indent`.
  const config = (indent: string, extra: string[] = []) =>
    `{\n${[...options.map(([k, v]) => `${k}: ${JSON.stringify(v)}`), ...extra]
      .map((line) => `${indent}  ${line},`)
      .join("\n")}\n${indent}}`;
  const props = options
    .map(([k, v]) => `\n  ${v === true ? k : `${k}="${v}"`}`)
    .join("");
  const sdk = {
    js: {
      language: "typescript",
      label: "React, Svelte & others",
      code: `// Once, in code that runs in the browser (e.g. main.ts)
import { init } from "@tbdhdev/beacon-sdk";

init(${config("")});`,
    },
    next: {
      language: "tsx",
      label: "Next.js",
      code: `// app/layout.tsx: render once in the root layout's <body>
import { Beacon } from "@tbdhdev/beacon-sdk/react";

<Beacon${props}
/>`,
    },
    tanstack: {
      language: "tsx",
      label: "TanStack Router & Start",
      code: `// src/router.tsx
import { initBeacon } from "@tbdhdev/beacon-sdk/tanstack-router";

export function getRouter() {
  const router = createRouter({ routeTree });

  initBeacon(router, ${config("  ")});

  return router;
}`,
    },
    vue: {
      language: "typescript",
      label: "Vue",
      code: `// main.ts
import { beacon } from "@tbdhdev/beacon-sdk/vue";

createApp(App)
  .use(router)
  .use(beacon, ${config("  ", ["router"])})
  .mount("#app");`,
    },
    nuxt: {
      language: "typescript",
      label: "Nuxt",
      code: `// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@tbdhdev/beacon-sdk/nuxt"],
  beacon: ${config("  ")},
});`,
    },
    sveltekit: {
      language: "svelte",
      label: "SvelteKit",
      code: `<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import { initBeacon } from "@tbdhdev/beacon-sdk/sveltekit";

  let { children } = $props();

  initBeacon(${config("  ")});
</script>

{@render children()}`,
    },
    solid: {
      language: "tsx",
      label: "Solid & SolidStart",
      code: `// Render once inside the router's root layout (src/app.tsx in SolidStart)
import { Beacon } from "@tbdhdev/beacon-sdk/solid";

<Beacon${props}
/>`,
    },
    astro: {
      language: "javascript",
      label: "Astro",
      code: `// astro.config.mjs
import beacon from "@tbdhdev/beacon-sdk/astro";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [beacon(${config("  ")})],
});`,
    },
  };
  const [framework, setFramework] = useState<keyof typeof sdk>("js");
  const serverSdk = `import { createBeaconServer } from "@tbdhdev/beacon-sdk/server";

const beacon = createBeaconServer({
  websiteId: "${website.id}",
  endpoint: "${endpoint}",
  apiKey: process.env.BEACON_API_KEY!,
});

await beacon.track("purchase", { amount: 49 });`;
  const queue = `<script>
  window.beacon = window.beacon || {
    q: [],
    track(...a) { this.q.push(["track", ...a]); },
    identify(...a) { this.q.push(["identify", ...a]); },
    page(...a) { this.q.push(["page", ...a]); },
    notFound() { this.q.push(["notFound"]); },
  };
</script>`;
  const serverEvent = `await fetch("${endpoint}", {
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
  const curl = `curl -X POST "${endpoint}" \\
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
          <code className="font-mono">&lt;head&gt;</code> of every page, or
          install the npm package in a framework app. No cookies.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="script">
          <TabsList className="flex-wrap">
            <TabsTrigger value="script">Script</TabsTrigger>
            <TabsTrigger value="npm">npm package</TabsTrigger>
            <TabsTrigger value="events">Custom events</TabsTrigger>
            <TabsTrigger value="types">TypeScript</TabsTrigger>
            <TabsTrigger value="server">Server & CI</TabsTrigger>
          </TabsList>
          <TabsContent value="script" className="grid gap-3 pt-2">
            <CopyBlock label="script tag" code={script} language="html" />
            <p className="text-muted-foreground text-sm">
              Optional: add this before the script so{" "}
              <code className="font-mono">beacon.track()</code>,{" "}
              <code className="font-mono">identify()</code>,{" "}
              <code className="font-mono">page()</code> and{" "}
              <code className="font-mono">notFound()</code> calls made before it
              loads are queued.
            </p>
            <CopyBlock label="queue stub" code={queue} language="html" />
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
          <TabsContent value="npm" className="grid gap-3 pt-2">
            <CopyBlock
              label="install command"
              code="npm install @tbdhdev/beacon-sdk"
              language="bash"
            />
            <Select
              value={framework}
              items={Object.entries(sdk).map(([value, { label }]) => ({
                value,
                label,
              }))}
              onValueChange={(v) => setFramework(v as keyof typeof sdk)}
            >
              <SelectTrigger className="w-full sm:w-64" aria-label="Framework">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(sdk).map(([value, { label }]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <CopyBlock
              label={`${sdk[framework].label} setup`}
              code={sdk[framework].code}
              language={sdk[framework].language}
            />
            <p className="text-muted-foreground text-sm">
              For custom events, import <code className="font-mono">track</code>
              , <code className="font-mono">identify</code>,{" "}
              <code className="font-mono">page</code> and{" "}
              <code className="font-mono">notFound</code> from{" "}
              <code className="font-mono">@tbdhdev/beacon-sdk</code>. They take
              the same arguments as{" "}
              <code className="font-mono">window.beacon</code>.
            </p>
          </TabsContent>
          <TabsContent value="events" className="grid gap-3 pt-2">
            <CopyBlock
              label="JavaScript API"
              language="javascript"
              code={`window.beacon.track("signup_clicked", { plan: "pro" });\nwindow.beacon.identify("user_123", { plan: "pro" }); // opt-in, logged-in apps only\nwindow.beacon.page("/virtual/path");\nwindow.beacon.notFound(); // from a single-page app's "not found" route`}
            />
            <CopyBlock
              label="HTML attributes"
              language="html"
              code={`<button data-beacon-event="signup_clicked" data-beacon-prop-plan="pro">\n  Sign up\n</button>`}
            />
          </TabsContent>
          <TabsContent value="types" className="grid gap-3 pt-2">
            <p className="text-muted-foreground text-sm">
              Save as <code className="font-mono">beacon.d.ts</code> for
              autocomplete on <code className="font-mono">window.beacon</code>.
            </p>
            <CopyBlock
              label="beacon.d.ts"
              code={beaconTypes}
              language="typescript"
            />
          </TabsContent>
          <TabsContent value="server" className="grid gap-3 pt-2">
            <p className="text-muted-foreground text-sm">
              Server-side events and deploy markers need an API key from
              Settings → API keys.
            </p>
            <CopyBlock
              label="Node SDK example"
              code={serverSdk}
              language="typescript"
            />
            <CopyBlock
              label="fetch example"
              code={serverEvent}
              language="javascript"
            />
            <CopyBlock label="curl example" code={curl} language="bash" />
            <CopyBlock
              label="deploy annotation"
              code={annotate}
              language="bash"
            />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
