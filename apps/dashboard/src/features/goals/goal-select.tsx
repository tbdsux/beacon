import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { orpc } from "@/lib/orpc-client";

const NONE = "none";

/** Picks the goal whose conversions the breakdowns show. Hidden until the website has goals. */
export function GoalSelect() {
  const { websiteId, goalId, setGoal } = useAnalyticsFilters();
  const goals = useQuery(
    orpc.goals.list.queryOptions({ input: { websiteId } }),
  );
  const id = useId();

  if (!goals.data?.length) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor={id} className="text-sm">
        Show conversions for
      </Label>
      <Select
        value={goals.data.some((g) => g.id === goalId) ? goalId! : NONE}
        items={[
          { value: NONE, label: "No goal" },
          ...goals.data.map((g) => ({ value: g.id, label: g.name })),
        ]}
        onValueChange={(v) => setGoal(!v || v === NONE ? undefined : v)}
      >
        <SelectTrigger id={id} className="bg-card w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No goal</SelectItem>
          {goals.data.map((g) => (
            <SelectItem key={g.id} value={g.id}>
              {g.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
