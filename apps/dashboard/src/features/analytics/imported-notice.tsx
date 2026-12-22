import { DatabaseImportIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { IMPORT_SOURCE_LABELS } from "@/features/imports/import-sources";
import { formatDay } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

/** Says when the overview has imported history in it, and turns that off and on. */
export function ImportedNotice() {
  const { overviewInput, goalId, search, setImported, shared } =
    useAnalyticsFilters();
  // The same query as the KPI cards.
  const { data } = useQuery(
    orpc.analytics.overview.queryOptions({ input: overviewInput }),
  );
  const imported = data?.imported;

  if (!imported || shared) {
    return null;
  }

  const sources = imported.sources
    .map((source) => IMPORT_SOURCE_LABELS[source])
    .join(" and ");
  const days = imported.days
    ? `${formatDay(imported.days.from)} to ${formatDay(imported.days.to)}`
    : "the previous period only";

  return (
    <div className="bg-info/5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-3 text-sm @5xl:px-6">
      <HugeiconsIcon
        strokeWidth={2}
        icon={DatabaseImportIcon}
        className="text-info size-4 shrink-0"
      />
      <p className="text-muted-foreground min-w-0 flex-1 basis-72">
        <span className="text-foreground font-medium">
          {imported.included
            ? `Includes data imported from ${sources} (${days}).`
            : `Data imported from ${sources} is left out (${days}).`}
        </span>{" "}
        {imported.filtered
          ? "Imported daily totals can't be filtered; remove the filters to see them."
          : imported.included &&
            "It has visitors per day only, so people who came back on another day count again."}
        {imported.included &&
          goalId &&
          " The breakdowns leave it out while they show conversions."}
      </p>
      {!imported.filtered && (
        <div className="flex items-center gap-2">
          <Switch
            id="imported"
            checked={search.imported}
            onCheckedChange={setImported}
          />
          <Label htmlFor="imported" className="text-sm">
            Imported data
          </Label>
        </div>
      )}
    </div>
  );
}
