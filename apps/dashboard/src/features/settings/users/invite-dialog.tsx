import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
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
  createInviteInputSchema,
  type CreateInviteInput,
} from "@/lib/schemas/invites";
import { USER_ROLES } from "@/lib/schemas/users";
import { InviteLink, type InviteResult } from "./invite-link";
import { ROLE_LABELS } from "./user-dialog";
import { WebsiteRoles } from "./website-access-dialog";

const defaultValues: CreateInviteInput = {
  email: "",
  role: "viewer",
  websites: [],
};

export function InviteDialog({
  canGrantSuperadmin,
  trigger,
}: {
  canGrantSuperadmin: boolean;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<InviteResult>();
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: createInviteInputSchema },
    onSubmit: async ({ value }) => {
      try {
        setCreated(
          await client.invites.create({
            ...value,
            // Superadmins see every website, so the picker is hidden for them.
            websites: value.role === "superadmin" ? [] : value.websites,
          }),
        );
        await queryClient.invalidateQueries({ queryKey: orpc.invites.key() });
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          form.reset();
          setCreated(undefined);
        }

        setOpen(next);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {created ? "Invite created" : "Invite user"}
          </DialogTitle>
          {!created && (
            <DialogDescription>
              They choose their own name and password. With an email address,
              the account gets that address and the link is emailed too.
            </DialogDescription>
          )}
        </DialogHeader>
        {created ? (
          <InviteLink invite={created} />
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.AppField name="email">
              {(f) => (
                <f.TextField
                  label="Email (optional)"
                  type="email"
                  autoComplete="off"
                />
              )}
            </form.AppField>
            <form.AppField name="role">
              {(f) => (
                <f.SelectField
                  label="Role"
                  options={USER_ROLES.filter(
                    (r) => canGrantSuperadmin || r !== "superadmin",
                  ).map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
                />
              )}
            </form.AppField>
            <form.Subscribe selector={(s) => s.values.role}>
              {(role) =>
                role !== "superadmin" && (
                  <form.Field name="websites">
                    {(f) => (
                      <fieldset className="grid gap-3">
                        <legend className="mb-3 text-sm font-medium">
                          Website access
                        </legend>
                        <WebsiteRoles
                          roles={f.state.value}
                          onChange={(websiteId, websiteRole) =>
                            f.handleChange([
                              ...f.state.value.filter(
                                (w) => w.websiteId !== websiteId,
                              ),
                              ...(websiteRole
                                ? [{ websiteId, role: websiteRole }]
                                : []),
                            ])
                          }
                        />
                      </fieldset>
                    )}
                  </form.Field>
                )
              }
            </form.Subscribe>
            <form.AppForm>
              <form.SubmitButton>Create invite</form.SubmitButton>
            </form.AppForm>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
