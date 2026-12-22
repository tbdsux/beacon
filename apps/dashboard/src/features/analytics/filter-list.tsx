import type { FilterField } from "@beacon/shared";
import { Cancel01Icon, FilterAddIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterDialog, type EditableFilters } from "./filter-dialog";
import { describeFilter, fieldLabel } from "./filter-labels";

/** Each filter as a chip to edit or remove, and the button that adds one. */
export function FilterList(editable: EditableFilters) {
  const { filters, setFilter } = editable;

  return (
    <>
      {Object.entries(filters).map(([key, filter]) => {
        const field = key as FilterField;

        return (
          filter && (
            <Badge
              key={field}
              variant="outline"
              className="bg-brand/10 border-brand/30 gap-1 py-1 pr-1.5"
            >
              <FilterDialog
                {...editable}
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
        {...editable}
        trigger={
          <Button type="button" variant="outline" size="sm">
            <HugeiconsIcon
              strokeWidth={2}
              icon={FilterAddIcon}
              className="size-4"
            />
            Filter
          </Button>
        }
      />
    </>
  );
}
