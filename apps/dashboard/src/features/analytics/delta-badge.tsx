import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { delta, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Change since the previous period; nothing without a baseline or a visible change. */
export function DeltaBadge({
  current,
  previous,
  format,
  lowerIsBetter = false,
}: {
  current: number;
  previous: number;
  format: (n: number) => string;
  lowerIsBetter?: boolean;
}) {
  const change = delta(current, previous);

  if (change === null || Math.abs(change) < 0.005) {
    return null;
  }

  const good = lowerIsBetter ? change < 0 : change > 0;

  return (
    <span
      className={cn(
        "tabular inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium",
        good ? "bg-brand/10 text-brand" : "bg-destructive/10 text-destructive",
      )}
      title={`Previous period: ${format(previous)}`}
    >
      <HugeiconsIcon
        strokeWidth={2}
        icon={change > 0 ? ArrowUpRight01Icon : ArrowDownRight01Icon}
        className="size-3"
      />
      {formatPercent(Math.abs(change))}
    </span>
  );
}
