import {
  FILTER_KEYS,
  FILTER_OPERATORS,
  PROP_FILTER_PREFIX,
  type Filter,
  type FilterField,
  type Filters,
} from "@beacon/shared";
import { useState, type ReactElement } from "react";
import { z } from "zod";
import { useAppForm } from "@/components/form/use-app-form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MAX_FILTER_VALUE, MAX_FILTERS } from "@/lib/schemas/analytics";
import { lineList } from "@/lib/schemas/websites";
import { FILTER_LABELS, fieldLabel, OPERATOR_LABELS } from "./filter-labels";

const PROPERTY = "prop";

const formSchema = z
  .object({
    dimension: z.enum([...FILTER_KEYS, PROPERTY]),
    property: z.string().trim().max(100),
    op: z.enum(FILTER_OPERATORS),
    values: lineList(z.string().max(MAX_FILTER_VALUE)).pipe(
      z
        .array(z.string())
        .min(1, "Add a value")
        .max(20, "Use at most 20 values"),
    ),
  })
  .refine((v) => v.dimension !== PROPERTY || v.property !== "", {
    path: ["property"],
    message: "Enter a property name",
  });

type FormValues = z.input<typeof formSchema>;

const DIMENSION_OPTIONS = FILTER_KEYS.map((key) => ({
  value: key,
  label: FILTER_LABELS[key],
}));

const OPERATOR_OPTIONS = FILTER_OPERATORS.map((op) => ({
  value: op,
  label: OPERATOR_LABELS[op],
}));

function initialValues(field?: FilterField, filter?: Filter): FormValues {
  const prop = field?.startsWith(PROP_FILTER_PREFIX) ?? false;

  return {
    dimension: prop ? PROPERTY : ((field as FormValues["dimension"]) ?? "path"),
    property: prop ? field!.slice(PROP_FILTER_PREFIX.length) : "",
    op: filter?.op ?? "is",
    values: filter?.values ?? [],
  };
}

export interface EditableFilters {
  filters: Filters;
  setFilter: (field: FilterField, filter: Filter | undefined) => void;
  /** The only dimensions on offer; without it all of them are, and event properties too. */
  only?: readonly string[] | undefined;
}

/** Adds a filter, or edits the one on `field` (its dimension then stays fixed). */
export function FilterDialog({
  field,
  trigger,
  filters,
  setFilter,
  only,
}: EditableFilters & {
  field?: FilterField;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const current = field && filters[field];
  // The URL keeps only the first MAX_FILTERS, so a new one past that would vanish.
  const full = !field && Object.keys(filters).length >= MAX_FILTERS;
  const form = useAppForm({
    defaultValues: initialValues(field, current),
    validators: { onSubmit: formSchema },
    onSubmit: ({ value }) => {
      const parsed = formSchema.parse(value);

      setFilter(
        parsed.dimension === PROPERTY
          ? `${PROP_FILTER_PREFIX}${parsed.property}`
          : parsed.dimension,
        { op: parsed.op, values: parsed.values },
      );
      setOpen(false);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          form.reset(initialValues(field, current));
        }

        setOpen(next);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {field ? `Edit ${fieldLabel(field)} filter` : "Add filter"}
          </DialogTitle>
        </DialogHeader>
        {full && (
          <p className="text-muted-foreground text-sm">
            You can use at most {MAX_FILTERS} filters. Remove one, or click a
            filter to change it.
          </p>
        )}
        <form
          hidden={full}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            // React bubbles this through the portal, into the form this dialog was opened from.
            e.stopPropagation();
            void form.handleSubmit();
          }}
        >
          {!field && (
            <>
              <form.AppField name="dimension">
                {(f) => (
                  <f.SelectField
                    label="Filter by"
                    options={
                      only
                        ? DIMENSION_OPTIONS.filter((o) =>
                            only.includes(o.value),
                          )
                        : [
                            ...DIMENSION_OPTIONS,
                            { value: PROPERTY, label: "Event property" },
                          ]
                    }
                  />
                )}
              </form.AppField>
              <form.Subscribe selector={(s) => s.values.dimension}>
                {(dimension) =>
                  dimension === PROPERTY && (
                    <form.AppField name="property">
                      {(f) => (
                        <f.TextField
                          label="Property name"
                          placeholder="plan"
                          className="font-mono"
                        />
                      )}
                    </form.AppField>
                  )
                }
              </form.Subscribe>
            </>
          )}
          <form.AppField name="op">
            {(f) => <f.SelectField label="Match" options={OPERATOR_OPTIONS} />}
          </form.AppField>
          <form.Subscribe
            selector={(s) => ({
              dimension: s.values.dimension,
              op: s.values.op,
            })}
          >
            {({ dimension, op }) => (
              <form.AppField name="values">
                {(f) => (
                  <f.ListField
                    label="Values"
                    description={[
                      dimension === "country"
                        ? "One per line, as two-letter codes like US."
                        : "One per line.",
                      op === "is" || op === "contains"
                        ? "Any of them can match."
                        : "None of them may match.",
                    ].join(" ")}
                  />
                )}
              </form.AppField>
            )}
          </form.Subscribe>
          <form.AppForm>
            <form.SubmitButton>
              {field ? "Save filter" : "Add filter"}
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
