import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import {
  defaultWebsiteInput,
  websiteInputSchema,
} from "@/lib/schemas/websites";
import { WebsiteFormFields } from "./website-form-fields";

export function CreateWebsiteDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const form = useAppForm({
    defaultValues: {
      ...defaultWebsiteInput,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    validators: { onSubmit: websiteInputSchema },
    onSubmit: async ({ value }) => {
      try {
        const { id } = await client.websites.create(value);

        await queryClient.invalidateQueries({ queryKey: orpc.websites.key() });
        setOpen(false);
        await navigate({
          to: "/websites/$websiteId",
          params: { websiteId: id },
          search: { tab: "settings" },
        });
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // The last created (or abandoned) site never prefills the next one.
        form.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <HugeiconsIcon
            strokeWidth={2}
            icon={PlusSignIcon}
            className="size-4"
          />{" "}
          Add website
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add website</DialogTitle>
          <DialogDescription>
            You&apos;ll get the tracking snippet on the next screen.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <WebsiteFormFields form={form} advanced={false} />
          <form.AppForm>
            <form.SubmitButton>Create website</form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
