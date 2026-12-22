import type { Granularity, RangeQuery } from "@beacon/db-clickhouse";
import type { Filters } from "@beacon/shared";

/** Pass `shared` from requireAnalyticsAccess wherever a share link can ask. */
export function toRange(
  input: {
    websiteId: string;
    from: string;
    to: string;
    filters: Filters;
  },
  shared = false,
): RangeQuery {
  return {
    websiteId: input.websiteId,
    from: new Date(input.from),
    to: new Date(input.to),
    filters: input.filters,
    shared,
  };
}

export function granularityFor(range: RangeQuery): Granularity {
  const days = (range.to.getTime() - range.from.getTime()) / 86_400_000;

  if (days <= 2) {
    return "hour";
  }

  return days <= 120 ? "day" : "month";
}
