import type { FilterKey } from "@beacon/shared";
import { Calendar03Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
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
import { useNow } from "@/hooks/use-now";
import { countryLabel } from "@/lib/format";
import { RANGE_PRESETS, todayIn, type RangePreset } from "./date-range";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

const FILTER_LABELS: Record<FilterKey, string> = {
  path: "Page",
  hostname: "Hostname",
  referrer: "Referrer",
  utmSource: "UTM source",
  utmMedium: "UTM medium",
  utmCampaign: "UTM campaign",
  browser: "Browser",
  os: "OS",
  device: "Device",
  country: "Country",
  region: "Region",
  city: "City",
  language: "Language",
  event: "Event",
};

export function AnalyticsToolbar() {
  const { search, timeZone, setRange, setCompare, setFilter } =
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
      {Object.entries(search.filters).map(([key, value]) => (
        <Badge
          key={key}
          variant="outline"
          className="bg-brand/10 border-brand/30 gap-1.5 py-1 pr-1.5"
        >
          {FILTER_LABELS[key as FilterKey]}:{" "}
          <span className="font-mono">
            {key === "country" ? countryLabel(value) : value}
          </span>
          <button
            type="button"
            aria-label={`Remove ${FILTER_LABELS[key as FilterKey]} filter`}
            className="hover:bg-foreground/10 rounded-full p-0.5"
            onClick={() => setFilter(key as FilterKey, undefined)}
          >
            <HugeiconsIcon
              strokeWidth={2}
              icon={Cancel01Icon}
              className="size-3"
            />
          </button>
        </Badge>
      ))}
    </div>
  );
}
