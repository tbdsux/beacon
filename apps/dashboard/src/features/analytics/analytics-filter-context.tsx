import type { Filter, FilterField, Filters } from "@beacon/shared";
import { useNavigate } from "@tanstack/react-router";
import { createContext, useMemo, type ReactNode } from "react";
import { useNow } from "@/hooks/use-now";
import {
  resolveRange,
  safeTimeZone,
  type DateRange,
  type RangePreset,
} from "./date-range";

export interface AnalyticsSearch {
  range: RangePreset;
  from?: string;
  to?: string;
  compare: boolean;
  /** Add imported history to the overview. */
  imported: boolean;
  filters: Filters;
  goal?: string;
}

export interface AnalyticsFilters {
  websiteId: string;
  /** The public share page: it cannot filter by event properties. */
  shared: boolean;
  timeZone: string;
  search: AnalyticsSearch;
  range: DateRange;
  previousRange: DateRange;
  /** Input shared by every range-based analytics query. */
  queryInput: DateRange & { websiteId: string; filters: Filters };
  /** `queryInput` for the overview, the one view that can add imported history. */
  overviewInput: AnalyticsFilters["queryInput"] & { imported: boolean };
  setRange: (range: RangePreset, custom?: { from: string; to: string }) => void;
  setCompare: (compare: boolean) => void;
  setImported: (imported: boolean) => void;
  setFilter: (field: FilterField, filter: Filter | undefined) => void;
  /** Replaces every filter, to apply a segment. */
  setFilters: (filters: Filters) => void;
  /** Goal whose conversions the breakdowns show; never set on the share page. */
  goalId: string | undefined;
  setGoal: (goalId: string | undefined) => void;
}

export const AnalyticsFilterContext = createContext<AnalyticsFilters | null>(
  null,
);

/** Date range, comparison and filters, stored in URL search params so every view is shareable. */
export function AnalyticsFilterProvider({
  websiteId,
  timeZone: siteTimeZone,
  search,
  shared = false,
  children,
}: {
  websiteId: string;
  timeZone: string;
  search: AnalyticsSearch;
  shared?: boolean;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const now = useNow();
  const timeZone = safeTimeZone(siteTimeZone);
  const resolved = resolveRange(search.range, search, timeZone, now);
  // Memo keys are the bound strings, which only change when the range snaps to a new hour or day.
  const { from, to } = resolved.range;
  const { from: previousFrom, to: previousTo } = resolved.previous;

  const value = useMemo<AnalyticsFilters>(() => {
    const range = { from, to };
    const queryInput = { websiteId, filters: search.filters, ...range };
    const update = (patch: (prev: AnalyticsSearch) => AnalyticsSearch) =>
      void navigate({
        to: ".",
        search: (prev) => patch(prev as AnalyticsSearch),
        replace: true,
      });

    return {
      websiteId,
      shared,
      timeZone,
      search,
      range,
      previousRange: { from: previousFrom, to: previousTo },
      queryInput,
      // The API leaves it out for visitors of a share link; its owner should see the same page.
      overviewInput: { ...queryInput, imported: !shared && search.imported },
      setRange: (preset, custom) =>
        update((prev) => ({
          ...prev,
          range: preset,
          from: custom?.from,
          to: custom?.to,
        })),
      setCompare: (compare) => update((prev) => ({ ...prev, compare })),
      setImported: (imported) => update((prev) => ({ ...prev, imported })),
      setFilter: (field, filter) =>
        update((prev) => {
          const filters = { ...prev.filters };

          if (filter === undefined) {
            delete filters[field];
          } else {
            filters[field] = filter;
          }

          return { ...prev, filters };
        }),
      setFilters: (filters) => update((prev) => ({ ...prev, filters })),
      goalId: shared ? undefined : search.goal,
      setGoal: (goal) => update((prev) => ({ ...prev, goal })),
    };
  }, [
    websiteId,
    shared,
    timeZone,
    search,
    navigate,
    from,
    to,
    previousFrom,
    previousTo,
  ]);

  return (
    <AnalyticsFilterContext.Provider value={value}>
      {children}
    </AnalyticsFilterContext.Provider>
  );
}
