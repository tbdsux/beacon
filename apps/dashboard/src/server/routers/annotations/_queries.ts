import { annotations } from "@beacon/db-postgres";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import type { Services } from "../../services";

/** Newest first, so the limit drops the oldest markers. */
export function listAnnotations(
  db: Services["db"],
  range: { websiteId: string; from: Date; to: Date },
  limit: number,
) {
  return db
    .select()
    .from(annotations)
    .where(
      and(
        eq(annotations.websiteId, range.websiteId),
        gte(annotations.occurredAt, range.from),
        lt(annotations.occurredAt, range.to),
      ),
    )
    .orderBy(desc(annotations.occurredAt))
    .limit(limit);
}
