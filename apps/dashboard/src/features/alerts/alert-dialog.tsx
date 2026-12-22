import { webhookUrlIssue } from "@beacon/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { toast } from "sonner";
import { z } from "zod";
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

const formSchema = z
  .object({
    websiteId: z.uuid("Pick a website"),
    type: z.enum(["digest", "spike", "zero_traffic", "vitals_regression"]),
    channel: z.enum(["email", "webhook"]),
    target: z.string().trim().min(1, "Required"),
    frequency: z.enum(["daily", "weekly"]),
    threshold: z.string(),
    format: z.enum(["generic", "discord", "slack", "telegram"]),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    // Same rule the server applies, shown before the round trip.
    const issue =
      v.channel === "webhook" && v.target.trim()
        ? webhookUrlIssue(v.target.trim())
        : null;

    if (issue) {
      ctx.addIssue({ code: "custom", message: issue, path: ["target"] });
    }
  });

type FormValues = z.input<typeof formSchema>;

export interface AlertRule {
  id: string;
  websiteId: string;
  type: FormValues["type"];
  channel: FormValues["channel"];
  isActive: boolean;
  config: {
    target: string;
    frequency?: "daily" | "weekly";
    threshold?: number;
    format?: FormValues["format"];
  };
}

function initialValues(
  rule: AlertRule | undefined,
  emailEnabled: boolean,
): FormValues {
  return {
    websiteId: rule?.websiteId ?? "",
    type: rule?.type ?? "digest",
    channel: rule?.channel ?? (emailEnabled ? "email" : "webhook"),
    target: rule?.config.target ?? "",
    frequency: rule?.config.frequency ?? "weekly",
    threshold: String(rule?.config.threshold ?? ""),
    format: rule?.config.format ?? "generic",
    isActive: rule?.isActive ?? true,
  };
}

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
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.alerts.upsert({
          id: rule?.id,
          websiteId: value.websiteId,
          type: value.type,
          channel: value.channel,
          isActive: value.isActive,
          config: {
            target: value.target,
            frequency: value.type === "digest" ? value.frequency : undefined,
            threshold:
              (value.type === "spike" || value.type === "zero_traffic") &&
              value.threshold
                ? Number(value.threshold)
                : undefined,
            format: value.channel === "webhook" ? value.format : undefined,
          },
        });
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
          <form.AppField name="websiteId">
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
