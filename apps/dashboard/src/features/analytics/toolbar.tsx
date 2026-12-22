import { FILTER_KEYS } from "@beacon/shared";
import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SegmentsMenu } from "@/features/segments/segments-menu";
import { useNow } from "@/hooks/use-now";
import { RANGE_PRESETS, todayIn, type RangePreset } from "./date-range";
import { FilterList } from "./filter-list";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

export function AnalyticsToolbar({
  canManage = false,
}: {
  canManage?: boolean;
}) {
  const { search, shared, timeZone, setRange, setCompare, setFilter } =
    useAnalyticsFilters();
  const today = todayIn(timeZone, useNow());

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Select
        value={search.range}
        items={RANGE_PRESETS}
        onValueChange={(v) => setRange(v as RangePreset)}
      >
        <SelectTrigger className="bg-card w-48" aria-label="Date range">
          <HugeiconsIcon
            strokeWidth={2}
            icon={Calendar03Icon}
            className="text-muted-foreground"
          />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(RANGE_PRESETS).map(([key, label]) => (
            <SelectItem key={key} value={key}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {search.range === "custom" && (
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="From"
            className="w-40"
            max={search.to ?? today}
            value={search.from ?? ""}
            onChange={(e) =>
              setRange("custom", {
                from: e.target.value,
                to: search.to ?? today,
              })
            }
          />
          <span className="text-muted-foreground text-sm">to</span>
          <Input
            type="date"
            aria-label="To"
            className="w-40"
            min={search.from}
            max={today}
            value={search.to ?? ""}
            onChange={(e) =>
              setRange("custom", {
                from: search.from ?? e.target.value,
                to: e.target.value,
              })
            }
          />
        </div>
      )}
      <div className="flex items-center gap-2">
        <Switch
          id="compare"
          checked={search.compare}
          onCheckedChange={setCompare}
        />
        <Label htmlFor="compare" className="text-sm">
          Compare to previous period
        </Label>
      </div>
      <FilterList
        filters={search.filters}
        setFilter={setFilter}
        // The server refuses event property filters from share links.
        only={shared ? FILTER_KEYS : undefined}
      />
      {!shared && <SegmentsMenu canManage={canManage} />}
    </div>
  );
}
