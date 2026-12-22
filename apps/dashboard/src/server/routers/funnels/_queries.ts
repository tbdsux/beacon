import { getFunnel, type RangeQuery } from "@beacon/db-clickhouse";
import { funnels } from "@beacon/db-postgres";
import { and, asc, eq } from "drizzle-orm";
import type { Services } from "../../services";

export function listFunnels(db: Services["db"], websiteId: string) {
  return db
    .select()
    .from(funnels)
    .where(eq(funnels.websiteId, websiteId))
    .orderBy(asc(funnels.name));
}

/** Visitors per step of one of the website's funnels, or null when it has no funnel with this ID. */
export async function evaluateFunnel(
  { db, clickhouse }: Pick<Services, "db" | "clickhouse">,
  funnelId: string,
  range: RangeQuery,
) {
  const funnel = await db.query.funnels.findFirst({
    where: and(
      eq(funnels.id, funnelId),
      eq(funnels.websiteId, range.websiteId),
    ),
  });

  if (!funnel) {
    return null;
  }

  const steps = await getFunnel(clickhouse, {
    ...range,
    steps: funnel.steps,
    windowSeconds: funnel.windowSeconds,
  });

  return { funnel, steps };
}
