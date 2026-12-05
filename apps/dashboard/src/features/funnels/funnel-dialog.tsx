import { funnelStepSchema, type FunnelStep } from "@beacon/shared";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { useAppForm } from "@/components/form/use-app-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";

const WINDOWS = [
  { value: "1800", label: "30 minutes" },
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "1 day" },
  { value: "604800", label: "7 days" },
];

const formSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  window: z.string(),
  steps: z.array(funnelStepSchema).min(2, "Add at least two steps").max(8),
});

interface FunnelDialogProps {
  websiteId: string;
  funnel?: {
    id: string;
    name: string;
    steps: FunnelStep[];
    windowSeconds: number;
  };
  trigger: ReactNode;
}

export function FunnelDialog({
  websiteId,
  funnel,
  trigger,
}: FunnelDialogProps) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: {
      name: funnel?.name ?? "",
      window: String(funnel?.windowSeconds ?? 86_400),
      steps: funnel?.steps ?? [
        { type: "pageview", value: "/" },
        { type: "pageview", value: "/pricing" },
      ],
    },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.funnels.upsert({
          id: funnel?.id,
          websiteId,
          name: value.name,
          steps: value.steps,
          windowSeconds: Number(value.window),
        });
        await queryClient.invalidateQueries({ queryKey: orpc.funnels.key() });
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
        // Cancelled edits and the last created funnel never leak into the next open.
        form.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{funnel ? "Edit funnel" : "New funnel"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(f) => <f.TextField label="Name" placeholder="Signup flow" />}
          </form.AppField>
          <form.AppField name="window">
            {(f) => (
              <f.SelectField
                label="Steps must complete within"
                options={WINDOWS}
              />
            )}
          </form.AppField>
          <form.Field name="steps" mode="array">
            {(steps) => (
              <div className="grid gap-3">
                <span className="text-sm font-medium">Steps (in order)</span>
                {steps.state.value.map((_, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-[8rem_1fr_auto] items-end gap-2"
                  >
                    <form.AppField name={`steps[${i}].type`}>
                      {(f) => (
                        <f.SelectField
                          label={`Step ${i + 1}`}
                          options={[
                            { value: "pageview", label: "Visited page" },
                            { value: "event", label: "Custom event" },
                          ]}
                        />
                      )}
                    </form.AppField>
                    <form.AppField name={`steps[${i}].value`}>
                      {(f) => (
                        <f.TextField
                          label="Path or event"
                          placeholder="/pricing or /blog/*"
                        />
                      )}
                    </form.AppField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove step ${i + 1}`}
                      disabled={steps.state.value.length <= 2}
                      onClick={() => steps.removeValue(i)}
                    >
                      <HugeiconsIcon
                        strokeWidth={2}
                        icon={Delete02Icon}
                        className="size-4"
                      />
                    </Button>
                  </div>
                ))}
                {steps.state.value.length < 8 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-fit"
                    onClick={() =>
                      steps.pushValue({ type: "pageview", value: "" })
                    }
                  >
                    <HugeiconsIcon
                      strokeWidth={2}
                      icon={PlusSignIcon}
                      className="size-4"
                    />{" "}
                    Add step
                  </Button>
                )}
              </div>
            )}
          </form.Field>
          <form.AppForm>
            <form.SubmitButton>
              {funnel ? "Save funnel" : "Create funnel"}
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
