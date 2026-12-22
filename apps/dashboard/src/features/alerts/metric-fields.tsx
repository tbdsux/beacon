import {
  ALERT_METRIC_KEYS,
  ALERT_METRICS,
  ALERT_MIN_SAMPLE,
  ALERT_WINDOWS,
  VITALS_FILTERS,
} from "@beacon/shared";
import { useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { FieldErrors } from "@/components/form/field-errors";
import { withForm } from "@/components/form/use-app-form";
import { FilterList } from "@/features/analytics/filter-list";
import { orpc } from "@/lib/orpc-client";
import { isGoalMetric, isVitalMetric } from "@/lib/schemas/alerts";
import { initialValues } from "./alert-form";

const METRIC_OPTIONS = ALERT_METRIC_KEYS.map((key) => ({
  value: key,
  label: ALERT_METRICS[key].label,
}));

const WINDOW_OPTIONS = Object.entries(ALERT_WINDOWS).map(([value, label]) => ({
  value,
  label: `L${label.slice(1)}`,
}));

const UNIT_LABELS = {
  "": "Threshold",
  "%": "Threshold (%)",
  s: "Threshold (seconds)",
  ms: "Threshold (ms)",
  currency: "Threshold (amount)",
} as const;

/** What a metric alert watches: the metric, its goal or currency, the comparison, window and filters. */
export const MetricFields = withForm({
  defaultValues: initialValues(undefined, false),
  render: function Render({ form }) {
    const filtersId = useId();
    const metric = useStore(form.store, (s) => s.values.metric);
    const websiteId = useStore(form.store, (s) => s.values.websiteId);
    const goals = useQuery({
      ...orpc.goals.list.queryOptions({ input: { websiteId } }),
      enabled: websiteId !== "" && isGoalMetric(metric),
    });

    return (
      <>
        <form.AppField name="metric">
          {(f) => <f.SelectField label="Metric" options={METRIC_OPTIONS} />}
        </form.AppField>
        {isGoalMetric(metric) && (
          <form.AppField name="goalId">
            {(f) => (
              <div className="grid gap-1">
                <f.SelectField
                  label="Goal"
                  options={(goals.data ?? []).map((g) => ({
                    value: g.id,
                    label: g.name,
                  }))}
                />
                {goals.data?.length === 0 && (
                  <p className="text-muted-foreground text-xs">
                    This website has no goals yet. Add one on its Goals tab.
                  </p>
                )}
              </div>
            )}
          </form.AppField>
        )}
        {metric === "revenue" && (
          <form.AppField name="currency">
            {(f) => (
              <f.TextField
                label="Currency"
                placeholder="EUR"
                maxLength={3}
                className="uppercase placeholder:normal-case"
              />
            )}
          </form.AppField>
        )}
        <div className="grid grid-cols-2 items-start gap-4">
          <form.AppField name="direction">
            {(f) => (
              <f.SelectField
                label="Alert when it is"
                options={[
                  { value: "above", label: "Above" },
                  { value: "below", label: "Below" },
                ]}
              />
            )}
          </form.AppField>
          <form.AppField name="threshold">
            {(f) => (
              <f.TextField
                label={UNIT_LABELS[ALERT_METRICS[metric].unit]}
                type="number"
                min={0}
                step="any"
              />
            )}
          </form.AppField>
        </div>
        <form.AppField name="windowHours">
          {(f) => (
            <f.SelectField label="Measured over" options={WINDOW_OPTIONS} />
          )}
        </form.AppField>
        <form.AppField name="filters">
          {(f) => (
            <div
              role="group"
              aria-labelledby={filtersId}
              className="grid gap-2"
            >
              <span id={filtersId} className="text-sm font-medium">
                Only traffic matching
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <FilterList
                  filters={f.state.value}
                  only={isVitalMetric(metric) ? VITALS_FILTERS : undefined}
                  setFilter={(field, filter) => {
                    const { [field]: _, ...rest } = f.state.value;

                    f.handleChange(
                      filter ? { ...rest, [field]: filter } : rest,
                    );
                  }}
                />
              </div>
              <FieldErrors
                id={`${filtersId}-error`}
                errors={f.state.meta.errors}
              />
            </div>
          )}
        </form.AppField>
        <p className="text-muted-foreground text-xs">
          Rates, averages and Web Vitals need at least {ALERT_MIN_SAMPLE}{" "}
          visitors, visits or page loads in the window. So do goal completions
          and revenue when alerting below.
        </p>
      </>
    );
  },
});
