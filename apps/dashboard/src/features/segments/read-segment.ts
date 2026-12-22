import type { Filters } from "@beacon/shared";
import { readFilters } from "@/features/analytics/search-schema";

export interface Segment {
  id: string;
  name: string;
  filters: Filters;
}

/** Reads stored filters like the URL's: a key this version no longer knows drops that filter, not the segment. */
export function readSegment({ id, name, filters }: Segment): Segment {
  return { id, name, filters: readFilters(filters) };
}

/** Ignores key order, which jsonb does not keep. */
export function sameFilters(a: Filters, b: Filters): boolean {
  const key = (filters: Filters) =>
    JSON.stringify(
      Object.entries(filters).sort(([x], [y]) => (x < y ? -1 : 1)),
    );

  return key(a) === key(b);
}
