import { websites } from "@beacon/db-postgres";
import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getServices } from "@/server/services";

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function badgeSvg(label: string, value: string): string {
  const lw = 6 * label.length + 12;
  const vw = 7 * value.length + 12;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20" role="img" aria-label="${escapeXml(`${label}: ${value}`)}"><rect width="${lw}" height="20" fill="#171b1e"/><rect x="${lw}" width="${vw}" height="20" fill="#3f7a3b"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle"><text x="${lw / 2}" y="14">${escapeXml(label)}</text><text x="${lw + vw / 2}" y="14">${escapeXml(value)}</text></g></svg>`;
}

/** All-time pageviews for websites with an open (passwordless) share link. `.svg` or `.json`. */
export const Route = createFileRoute("/api/v1/badge/$websiteId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const [id = "", ext = "svg"] = params.websiteId.split(".");
        const { db, clickhouse, redis } = getServices();
        const website = z.uuid().safeParse(id).success
          ? await db.query.websites.findFirst({ where: eq(websites.id, id) })
          : undefined;

        if (
          !website?.isActive ||
          !website.publicShareId ||
          website.publicSharePasswordHash
        ) {
          return new Response("Not found", { status: 404 });
        }

        // Public and cache-bustable with query strings, so ClickHouse is hit at most every 5 minutes.
        // Keyed on the stored (lower-case) id: the path id's case varies but matches the same row.
        const cacheKey = `badge:views:${website.id}`;
        const cached = await redis.get(cacheKey);
        let views = Number(cached);

        if (cached === null) {
          const result = await clickhouse.query({
            query:
              "SELECT sum(events) AS views FROM analytics.hourly_stats WHERE website_id = {id:UUID} AND event_type = 1",
            query_params: { id: website.id },
            format: "JSONEachRow",
          });
          const [row] = await result.json<{ views: number | string }>();

          views = Number(row?.views ?? 0);
          await redis.set(cacheKey, String(views), "EX", 300);
        }

        const headers = {
          "cache-control": "public, max-age=300",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
        };

        if (ext === "json") {
          return Response.json({ views }, { headers });
        }

        return new Response(
          badgeSvg("views", new Intl.NumberFormat("en").format(views)),
          {
            headers: { ...headers, "content-type": "image/svg+xml" },
          },
        );
      },
    },
  },
});
