import { DEPLOY_CATEGORY } from "@beacon/shared";
import { and, asc, desc, eq, gt, lt, ne } from "drizzle-orm";
import type { Db } from "./client";
import { annotations } from "./schema";

/** When the deploys right before and after this one happened, if there are any. */
export async function nearestDeploys(
  db: Db,
  deploy: { id: string; websiteId: string; occurredAt: Date },
): Promise<{ previous?: Date; next?: Date }> {
  const nearest = (after: boolean) =>
    db
      .select({ at: annotations.occurredAt })
      .from(annotations)
      .where(
        and(
          eq(annotations.websiteId, deploy.websiteId),
          eq(annotations.category, DEPLOY_CATEGORY),
          // Postgres keeps microseconds and a Date does not, so by time alone a deploy could follow itself.
          ne(annotations.id, deploy.id),
          (after ? gt : lt)(annotations.occurredAt, deploy.occurredAt),
        ),
      )
      .orderBy((after ? asc : desc)(annotations.occurredAt))
      .limit(1);
  const [[previous], [next]] = await Promise.all([
    nearest(false),
    nearest(true),
  ]);

  return { previous: previous?.at, next: next?.at };
}
