// Writes the cloud provider IP ranges that the ingest service embeds, from the lists the providers
// publish themselves. Run it now and then, and commit the result:
// pnpm --filter @beacon/scripts datacenter-ranges
import { writeFile } from "node:fs/promises";
import { isIPv6 } from "node:net";
import { fileURLToPath } from "node:url";

/** First and last address, as numbers. IPv4 and IPv6 are kept apart. */
type Range = [bigint, bigint];
interface Prefixes {
  v4: Range[];
  v6: Range[];
}

const OUTPUT = fileURLToPath(
  new URL(
    "../../services/ingest/internal/enrich/datacenters.txt",
    import.meta.url,
  ),
);

async function download(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });

  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }

  return response.text();
}

const json = async <T>(url: string) => JSON.parse(await download(url)) as T;
/** First column of a geofeed (RFC 8805) or a plain list. */
const firstColumn = (text: string) =>
  text
    .split("\n")
    .map((line) => line.split(",")[0]!.trim())
    .filter((prefix) => prefix && !prefix.startsWith("#"));

async function aws() {
  const list = await json<{
    prefixes: { ip_prefix: string; service: string }[];
    ipv6_prefixes: { ipv6_prefix: string; service: string }[];
  }>("https://ip-ranges.amazonaws.com/ip-ranges.json");
  const all = [
    ...list.prefixes.map((p) => ({ ...p, prefix: p.ip_prefix })),
    ...list.ipv6_prefixes.map((p) => ({ ...p, prefix: p.ipv6_prefix })),
  ];
  const of = (...services: string[]) =>
    all.filter((p) => services.includes(p.service)).map((p) => p.prefix);

  return {
    include: of("EC2"),
    // People: visitors behind CloudFront and Global Accelerator, and virtual desktops.
    exclude: of(
      "CLOUDFRONT",
      "CLOUDFRONT_ORIGIN_FACING",
      "GLOBALACCELERATOR",
      "WORKSPACES_GATEWAYS",
    ),
  };
}

async function googleCloud() {
  const list = await json<{
    prefixes: { ipv4Prefix?: string; ipv6Prefix?: string }[];
  }>("https://www.gstatic.com/ipranges/cloud.json");

  return {
    include: list.prefixes.flatMap((p) => p.ipv4Prefix ?? p.ipv6Prefix ?? []),
  };
}

async function azure() {
  // The file's address changes every week; Microsoft only links it from this page.
  const page = await download(
    "https://www.microsoft.com/en-us/download/details.aspx?id=56519",
  );
  const url =
    /https:\/\/download\.microsoft\.com\/[^"\s]+\/ServiceTags_Public_\d+\.json/.exec(
      page,
    )?.[0];

  if (!url) {
    throw new Error("Azure: no ServiceTags link on the download page");
  }

  const { values } = await json<{
    values: { name: string; properties: { addressPrefixes: string[] } }[];
  }>(url);
  const of = (names: RegExp) =>
    values
      .filter(({ name }) => names.test(name))
      .flatMap(({ properties }) => properties.addressPrefixes);

  return {
    include: of(/^AzureCloud$/),
    // People: visitors behind Front Door, virtual desktops and Microsoft's own web proxy.
    exclude: of(
      /^(AzureFrontDoor(\..+)?|Windows365|WindowsVirtualDesktop|MicrosoftCloudAppSecurity)$/,
    ),
  };
}

async function oracle() {
  const { regions } = await json<{ regions: { cidrs: { cidr: string }[] }[] }>(
    "https://docs.oracle.com/en-us/iaas/tools/public_ip_ranges.json",
  );

  return { include: regions.flatMap((r) => r.cidrs.map((c) => c.cidr)) };
}

const list = (url: string) => async () => ({
  include: firstColumn(await download(url)),
});

const PROVIDERS: Record<
  string,
  () => Promise<{ include: string[]; exclude?: string[] }>
> = {
  AWS: aws,
  "Google Cloud": googleCloud,
  Azure: azure,
  Oracle: oracle,
  DigitalOcean: list("https://digitalocean.com/geo/google.csv"),
  Linode: list("https://geoip.linode.com/"),
  Vultr: list("https://geofeed.constant.com/?csv"),
};

/** Networks that carry real visitors, left out even where a provider lists them as its own. */
async function relays(): Promise<string[]> {
  const fastly = await json<{
    addresses: string[];
    ipv6_addresses: string[];
  }>("https://api.fastly.com/public-ip-list");

  return [
    ...fastly.addresses,
    ...fastly.ipv6_addresses,
    ...firstColumn(await download("https://www.cloudflare.com/ips-v4")),
    ...firstColumn(await download("https://www.cloudflare.com/ips-v6")),
    // iCloud Private Relay: Safari visitors, through Akamai, Cloudflare and Fastly.
    ...firstColumn(
      await download("https://mask-api.icloud.com/egress-ip-ranges.csv"),
    ),
  ];
}

function toNumber(ip: string): bigint {
  if (!isIPv6(ip)) {
    return ip.split(".").reduce((sum, part) => sum * 256n + BigInt(part), 0n);
  }

  const [head = "", tail] = ip.split("::");
  const groups = (text = "") => (text ? text.split(":") : []);
  const zeros = 8 - groups(head).length - groups(tail).length;

  return [
    ...groups(head),
    ...Array<string>(zeros).fill("0"),
    ...groups(tail),
  ].reduce((sum, group) => sum * 65_536n + BigInt(`0x${group}`), 0n);
}

function toText(value: bigint, v6: boolean): string {
  const [parts, bits] = v6 ? [8, 16n] : [4, 8n];
  const groups = Array.from(
    { length: parts },
    (_, i) => (value >> (BigInt(parts - 1 - i) * bits)) & ((1n << bits) - 1n),
  );

  // The URL parser writes IPv6 in its short form.
  return v6
    ? new URL(
        `http://[${groups.map((g) => g.toString(16)).join(":")}]`,
      ).hostname.slice(1, -1)
    : groups.join(".");
}

function parse(prefixes: string[]): Prefixes {
  const out: Prefixes = { v4: [], v6: [] };

  for (const prefix of prefixes) {
    const [ip = "", length] = prefix.split("/");
    const v6 = isIPv6(ip);
    const bits = v6 ? 128 : 32;
    const size = 1n << BigInt(bits - Number(length ?? bits));
    const start = (toNumber(ip) / size) * size;

    out[v6 ? "v6" : "v4"].push([start, start + size - 1n]);
  }

  return out;
}

/** Sorts ranges and joins the ones that overlap or touch. */
function merge(ranges: Range[]): Range[] {
  const out: Range[] = [];

  for (const [from, to] of ranges.toSorted((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const last = out.at(-1);

    if (last && from <= last[1] + 1n) {
      last[1] = to > last[1] ? to : last[1];
    } else {
      out.push([from, to]);
    }
  }

  return out;
}

function subtract(ranges: Range[], holes: Range[]): Range[] {
  let rest = ranges;

  for (const [from, to] of holes) {
    rest = rest.flatMap((range): Range[] => {
      if (to < range[0] || from > range[1]) {
        return [range];
      }

      const parts: Range[] = [
        [range[0], from - 1n],
        [to + 1n, range[1]],
      ];

      return parts.filter(([start, end]) => start <= end);
    });
  }

  return rest;
}

const include: Prefixes = { v4: [], v6: [] };
const exclude = parse(await relays());

for (const [name, load] of Object.entries(PROVIDERS)) {
  const provider = await load();

  // A list that comes back nearly empty has moved or changed its format.
  if (provider.include.length < 50) {
    throw new Error(`${name}: only ${provider.include.length} prefixes`);
  }

  console.log(`${name}: ${provider.include.length} prefixes`);

  const own = parse(provider.include);
  const holes = parse(provider.exclude ?? []);

  include.v4.push(...own.v4);
  include.v6.push(...own.v6);
  exclude.v4.push(...holes.v4);
  exclude.v6.push(...holes.v6);
}

const lines = (["v4", "v6"] as const).flatMap((family) =>
  subtract(merge(include[family]), merge(exclude[family])).map((range) =>
    range.map((ip) => toText(ip, family === "v6")).join("-"),
  ),
);

await writeFile(
  OUTPUT,
  `# Generated by infra/scripts/datacenter-ranges.ts on ${new Date().toISOString().slice(0, 10)}. Do not edit.
# IP ranges published by ${Object.keys(PROVIDERS).join(", ")}.
${lines.join("\n")}
`,
);
console.log(`Wrote ${lines.length} ranges to ${OUTPUT}`);
