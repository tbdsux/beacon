import { dayIn, type SearchQuery } from "@beacon/db-clickhouse";
import { searchConsoleLinks, type Db } from "@beacon/db-postgres";
import { enqueueSearchConsoleSync, type Queues } from "@beacon/queue";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { searchRangeSchema } from "@/lib/schemas/search-console";
import type { SafeUser } from "../../auth/session";
import { requireWebsite } from "../../auth/website-access";

export const findLink = (db: Db, websiteId: string) =>
  db.query.searchConsoleLinks.findFirst({
    where: eq(searchConsoleLinks.websiteId, websiteId),
  });

/** Queues a sync and shows it as running right away, so the dashboard follows it from the start. */
export async function startSync(
  { db, queues }: { db: Db; queues: Queues },
  linkId: string,
): Promise<void> {
  // Not while one runs: that would throw its progress back to 0.
  await db
    .update(searchConsoleLinks)
    .set({ progress: 0, error: null })
    .where(
      and(
        eq(searchConsoleLinks.id, linkId),
        isNull(searchConsoleLinks.progress),
      ),
    );

  try {
    await enqueueSearchConsoleSync(queues, linkId);
  } catch (error) {
    await db
      .update(searchConsoleLinks)
      .set({ progress: null })
      .where(eq(searchConsoleLinks.id, linkId));

    throw error;
  }
}

/**
 * The stored days for the dashboard's range, or null while no property is linked. The site's calendar
 * days are used as they are, although Google cuts its days in Pacific time.
 */
export async function searchQuery(
  ctx: { db: Db; user: SafeUser },
  input: z.infer<typeof searchRangeSchema>,
): Promise<SearchQuery | null> {
  const { website } = await requireWebsite(ctx, input.websiteId, "view");
  const link = await findLink(ctx.db, input.websiteId);

  return link
    ? {
        websiteId: website.id,
        linkId: link.id,
        from: dayIn(website.timezone, new Date(input.from)),
        to: dayIn(website.timezone, new Date(input.to).getTime() - 1),
      }
    : null;
}
