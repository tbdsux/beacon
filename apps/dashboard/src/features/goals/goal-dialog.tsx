import type { FunnelStep } from "@beacon/shared";
import { useQueryClient } from "@tanstack/react-query";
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
import { goalFormSchema } from "@/lib/schemas/goals";

export interface Goal {
  id: string;
  name: string;
  type: FunnelStep["type"];
  value: string;
}

export function GoalDialog({
  websiteId,
  goal,
  trigger,
}: {
  websiteId: string;
  goal?: Goal;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: {
      name: goal?.name ?? "",
      type: goal?.type ?? "event",
      value: goal?.value ?? "",
    },
    validators: { onSubmit: goalFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.goals.upsert({ id: goal?.id, websiteId, ...value });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.goals.key() }),
          // Breakdowns hold conversions of the goal as it was.
          queryClient.invalidateQueries({
            queryKey: orpc.analytics.metrics.key(),
          }),
        ]);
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
        // Cancelled edits and the last created goal never leak into the next open.
        form.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "New goal"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(f) => <f.TextField label="Name" placeholder="Signup" />}
          </form.AppField>
          <form.AppField name="type">
            {(f) => (
              <f.SelectField
                label="Completed when a visitor"
                options={[
                  { value: "event", label: "Sends a custom event" },
                  { value: "pageview", label: "Visits a page" },
                ]}
              />
            )}
          </form.AppField>
          <form.Subscribe selector={(s) => s.values.type}>
            {(type) => (
              <form.AppField name="value">
                {(f) =>
                  type === "event" ? (
                    <f.TextField
                      label="Event name"
                      placeholder="signup"
                      className="font-mono"
                    />
                  ) : (
                    <f.TextField
                      label="Path"
                      placeholder="/thank-you or /docs/*"
                      description="End with * to match every page that starts with it."
                      className="font-mono"
                    />
                  )
                }
              </form.AppField>
            )}
          </form.Subscribe>
          <form.AppForm>
            <form.SubmitButton>
              {goal ? "Save goal" : "Create goal"}
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
