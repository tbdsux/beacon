import type { FilterField } from "@beacon/shared";
import {
  Calendar03Icon,
  Cancel01Icon,
  FilterAddIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { FilterDialog } from "./filter-dialog";
import { describeFilter, fieldLabel } from "./filter-labels";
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
      {Object.entries(search.filters).map(([key, filter]) => {
        const field = key as FilterField;

        return (
          filter && (
            <Badge
              key={field}
              variant="outline"
              className="bg-brand/10 border-brand/30 gap-1 py-1 pr-1.5"
            >
              <FilterDialog
                field={field}
                trigger={
                  <button
                    type="button"
                    className="max-w-80 truncate hover:underline"
                    aria-label={`Edit filter: ${describeFilter(field, filter)}`}
                  >
                    {describeFilter(field, filter)}
                  </button>
                }
              />
              <button
                type="button"
                aria-label={`Remove ${fieldLabel(field)} filter`}
                className="hover:bg-foreground/10 rounded-full p-0.5"
                onClick={() => setFilter(field, undefined)}
              >
                <HugeiconsIcon
                  strokeWidth={2}
                  icon={Cancel01Icon}
                  className="size-3"
                />
              </button>
            </Badge>
          )
        );
      })}
      <FilterDialog
        trigger={
          <Button variant="outline" size="sm">
            <HugeiconsIcon
              strokeWidth={2}
              icon={FilterAddIcon}
              className="size-4"
            />
            Filter
          </Button>
        }
      />
      {!shared && <SegmentsMenu canManage={canManage} />}
    </div>
  );
}
