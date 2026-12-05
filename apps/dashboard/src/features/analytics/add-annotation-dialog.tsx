import { Flag02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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

const schema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  category: z.string().trim().min(1).max(50),
  occurredAt: z.string().min(1, "Pick a time"),
});

export function AddAnnotationDialog({ websiteId }: { websiteId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: blank(),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      try {
        await client.annotations.create({
          websiteId,
          ...value,
          occurredAt: new Date(value.occurredAt).toISOString(),
        });
        await queryClient.invalidateQueries({
          queryKey: orpc.annotations.key(),
        });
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
        // A blank form stamped with the current time on every open.
        if (next) {
          form.reset(blank());
        }

        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <HugeiconsIcon strokeWidth={2} icon={Flag02Icon} className="size-4" />{" "}
          Annotate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add annotation</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="title">
            {(f) => <f.TextField label="Title" placeholder="v2.3 deployed" />}
          </form.AppField>
          <form.AppField name="category">
            {(f) => <f.TextField label="Category" />}
          </form.AppField>
          <form.AppField name="occurredAt">
            {(f) => <f.TextField label="When" type="datetime-local" />}
          </form.AppField>
          <form.AppForm>
            <form.SubmitButton>Add annotation</form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function blank() {
  return { title: "", category: "deploy", occurredAt: localNow() };
}

function localNow(): string {
  const d = new Date();

  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());

  return d.toISOString().slice(0, 16);
}
