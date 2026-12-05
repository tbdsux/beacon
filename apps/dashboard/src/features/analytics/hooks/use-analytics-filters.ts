import { useContext } from "react";
import {
  AnalyticsFilterContext,
  type AnalyticsFilters,
} from "../analytics-filter-context";

export function useAnalyticsFilters(): AnalyticsFilters {
  const ctx = useContext(AnalyticsFilterContext);

  if (!ctx) {
    throw new Error(
      "useAnalyticsFilters must be used inside <AnalyticsFilterProvider>",
    );
  }

  return ctx;
}
