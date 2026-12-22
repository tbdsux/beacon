import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import {
  alertFormSchema,
  initialValues,
  toAlertInput,
  type AlertRule,
} from "./alert-form";
import { MetricFields } from "./metric-fields";

export function AlertDialog({
  rule,
  trigger,
}: {
  rule?: AlertRule;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const websites = useQuery(orpc.websites.list.queryOptions());
  const emailEnabled =
    useQuery(orpc.alerts.channels.queryOptions()).data?.email ?? false;
  const form = useAppForm({
    defaultValues: initialValues(rule, emailEnabled),
    validators: { onSubmit: alertFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.alerts.upsert({ id: rule?.id, ...toAlertInput(value) });
        await queryClient.invalidateQueries({ queryKey: orpc.alerts.key() });
        setOpen(false);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Fresh values on every open, with the channel matching whether email is set up.
        if (next) {
          form.reset(initialValues(rule, emailEnabled));
        }

        setOpen(next);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{rule ? "Edit alert" : "New alert"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField
            name="websiteId"
            // Goals belong to one website.
            listeners={{ onChange: () => form.setFieldValue("goalId", "") }}
          >
            {(f) => (
              <f.SelectField
                label="Website"
                options={(websites.data ?? []).map((w) => ({
                  value: w.id,
                  label: w.name,
                }))}
              />
            )}
          </form.AppField>
          <form.AppField name="type">
            {(f) => (
              <f.SelectField
                label="Type"
                options={[
                  { value: "digest", label: "Scheduled digest" },
                  { value: "spike", label: "Traffic spike" },
                  { value: "zero_traffic", label: "No traffic (downtime)" },
                  {
                    value: "vitals_regression",
                    label: "Web Vitals worse after a deploy",
                  },
                  { value: "metric", label: "Metric above or below a value" },
                ]}
              />
            )}
          </form.AppField>
          <form.Subscribe selector={(s) => s.values.type}>
            {(type) =>
              type === "digest" ? (
                <form.AppField name="frequency">
                  {(f) => (
                    <f.SelectField
                      label="Frequency"
                      options={[
                        { value: "daily", label: "Daily (08:00 UTC)" },
                        {
                          value: "weekly",
                          label: "Weekly (Mondays 08:00 UTC)",
                        },
                      ]}
                    />
                  )}
                </form.AppField>
              ) : type === "metric" ? (
                <MetricFields form={form} />
              ) : type === "vitals_regression" ? (
                <p className="text-muted-foreground text-xs">
                  Sent once per deploy when a p75 gets at least 20% worse. Needs
                  deploy annotations and about 100 page loads on each side of
                  the deploy.
                </p>
              ) : (
                <form.AppField name="threshold">
                  {(f) => (
                    <f.TextField
                      label={
                        type === "spike"
                          ? "Spike multiplier"
                          : "Hours without pageviews"
                      }
                      type="number"
                      min={1}
                      placeholder={type === "spike" ? "3" : "24"}
                    />
                  )}
                </form.AppField>
              )
            }
          </form.Subscribe>
          <form.AppField name="channel">
            {(f) => (
              <div className="grid gap-1">
                <f.SelectField
                  label="Deliver via"
                  options={[
                    ...(emailEnabled || rule?.channel === "email"
                      ? [{ value: "email", label: "Email" }]
                      : []),
                    { value: "webhook", label: "Webhook" },
                  ]}
                />
                {!emailEnabled && (
                  <p className="text-muted-foreground text-xs">
                    Email is off until a superadmin sets up SMTP under Settings.
                  </p>
                )}
              </div>
            )}
          </form.AppField>
          <form.Subscribe selector={(s) => s.values.channel}>
            {(channel) => (
              <>
                <form.AppField name="target">
                  {(f) => (
                    <f.TextField
                      label={
                        channel === "email" ? "Email address" : "Webhook URL"
                      }
                      placeholder={
                        channel === "email"
                          ? "you@example.com"
                          : "https://discord.com/api/webhooks/…"
                      }
                    />
                  )}
                </form.AppField>
                {channel === "webhook" && (
                  <form.AppField name="format">
                    {(f) => (
                      <f.SelectField
                        label="Payload format"
                        options={[
                          { value: "generic", label: "Generic JSON" },
                          { value: "discord", label: "Discord" },
                          { value: "slack", label: "Slack" },
                          {
                            value: "telegram",
                            label: "Telegram (chat_id in URL)",
                          },
                        ]}
                      />
                    )}
                  </form.AppField>
                )}
              </>
            )}
          </form.Subscribe>
          <form.AppField name="isActive">
            {(f) => <f.SwitchField label="Active" />}
          </form.AppField>
          <form.AppForm>
            <form.SubmitButton>
              {rule ? "Save alert" : "Create alert"}
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
