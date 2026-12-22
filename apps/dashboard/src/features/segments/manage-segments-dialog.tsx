import { Delete02Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";
import type { Segment } from "./read-segment";
import { describeFilters, SegmentDialog } from "./segment-dialog";

export function ManageSegmentsDialog({
  segments,
  open,
  onOpenChange,
}: {
  segments: Segment[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage segments</DialogTitle>
        </DialogHeader>
        {segments.length === 0 && (
          <p className="text-muted-foreground text-sm">No segments left.</p>
        )}
        <ul className="grid gap-3">
          {segments.map((s) => (
            <SegmentRow key={s.id} segment={s} />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function SegmentRow({ segment }: { segment: Segment }) {
  const [editing, setEditing] = useState(false);
  const { websiteId } = useAnalyticsFilters();
  const queryClient = useQueryClient();
  const remove = useMutation(
    orpc.segments.delete.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.segments.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <li className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{segment.name}</p>
        <p className="text-muted-foreground truncate text-xs">
          {describeFilters(segment.filters)}
        </p>
      </div>
      <div className="flex gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${segment.name}`}
          onClick={() => setEditing(true)}
        >
          <HugeiconsIcon
            strokeWidth={2}
            icon={PencilEdit02Icon}
            className="size-4"
          />
        </Button>
        <SegmentDialog
          segment={segment}
          open={editing}
          onOpenChange={setEditing}
        />
        <ConfirmDialog
          trigger={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${segment.name}`}
            >
              <HugeiconsIcon
                strokeWidth={2}
                icon={Delete02Icon}
                className="size-4"
              />
            </Button>
          }
          title={`Delete "${segment.name}"?`}
          description="Everyone who can see this website loses the segment. Your analytics data is not affected."
          action="Delete segment"
          onConfirm={() => remove.mutateAsync({ id: segment.id, websiteId })}
        />
      </div>
    </li>
  );
}
