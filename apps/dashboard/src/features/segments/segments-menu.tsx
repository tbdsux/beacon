import { Bookmark02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";
import { ManageSegmentsDialog } from "./manage-segments-dialog";
import { readSegment, sameFilters } from "./read-segment";
import { SegmentDialog } from "./segment-dialog";

/** Applies the website's saved filter sets; site admins also save and edit them here. */
export function SegmentsMenu({ canManage }: { canManage: boolean }) {
  const [dialog, setDialog] = useState<"save" | "manage">();
  const { websiteId, search, setFilters } = useAnalyticsFilters();
  const query = useQuery(
    orpc.segments.list.queryOptions({ input: { websiteId } }),
  );
  const segments = (query.data ?? []).map(readSegment);
  const filtered = Object.keys(search.filters).length > 0;
  const active = filtered
    ? segments.find((s) => sameFilters(s.filters, search.filters))
    : undefined;

  if (!canManage && segments.length === 0) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
          <HugeiconsIcon
            strokeWidth={2}
            icon={Bookmark02Icon}
            className="size-4"
          />
          <span className="max-w-48 truncate">
            {active ? `Segment: ${active.name}` : "Segments"}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-64">
          {segments.length === 0 && (
            <p className="text-muted-foreground px-1.5 py-1 text-xs">
              {query.isError
                ? errorMessage(query.error)
                : "Save the filters you use often, then apply them here."}
            </p>
          )}
          <DropdownMenuRadioGroup
            value={active?.id ?? ""}
            onValueChange={(id: string) => {
              const segment = segments.find((s) => s.id === id);

              if (segment) {
                setFilters(segment.filters);
              }
            }}
          >
            {segments.map((s) => (
              <DropdownMenuRadioItem key={s.id} value={s.id} closeOnClick>
                <span className="truncate">{s.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {canManage && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!filtered || active !== undefined}
                onClick={() => setDialog("save")}
              >
                Save current filters…
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={segments.length === 0}
                onClick={() => setDialog("manage")}
              >
                Manage segments…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {canManage && (
        <>
          <SegmentDialog
            open={dialog === "save"}
            onOpenChange={(open) => setDialog(open ? "save" : undefined)}
          />
          <ManageSegmentsDialog
            segments={segments}
            open={dialog === "manage"}
            onOpenChange={(open) => setDialog(open ? "manage" : undefined)}
          />
        </>
      )}
    </>
  );
}
