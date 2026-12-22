import type { FilterField, Filters } from "@beacon/shared";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { useAppForm } from "@/components/form/use-app-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { describeFilter } from "@/features/analytics/filter-labels";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { segmentInputSchema } from "@/lib/schemas/segments";
import { sameFilters, type Segment } from "./read-segment";

const formSchema = segmentInputSchema
  .pick({ name: true })
  .extend({ replace: z.boolean() });

export function describeFilters(filters: Filters): string {
  return Object.entries(filters)
    .map(([field, filter]) => describeFilter(field as FilterField, filter!))
    .join(" · ");
}

/** Saves the current filters as a new segment, or renames `segment` and optionally gives it the current filters. */
export function SegmentDialog({
  segment,
  open,
  onOpenChange,
}: {
  segment?: Segment;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { websiteId, search } = useAnalyticsFilters();
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: { name: segment?.name ?? "", replace: false },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.segments.upsert({
          id: segment?.id,
          websiteId,
          name: value.name,
          filters: segment && !value.replace ? segment.filters : search.filters,
        });
        await queryClient.invalidateQueries({ queryKey: orpc.segments.key() });
        formApi.reset();
        onOpenChange(false);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });
  const canReplace =
    segment !== undefined &&
    Object.keys(search.filters).length > 0 &&
    !sameFilters(segment.filters, search.filters);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Cancelled edits never leak into the next open.
        form.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{segment ? "Edit segment" : "Save segment"}</DialogTitle>
          <DialogDescription className="break-words">
            {describeFilters(segment?.filters ?? search.filters)}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(f) => (
              <f.TextField
                label="Name"
                placeholder="Mobile visitors in the US"
              />
            )}
          </form.AppField>
          {canReplace && (
            <form.AppField name="replace">
              {(f) => (
                <f.SwitchField
                  label="Replace its filters with the current ones"
                  description={describeFilters(search.filters)}
                />
              )}
            </form.AppField>
          )}
          <form.AppForm>
            <form.SubmitButton>Save segment</form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
