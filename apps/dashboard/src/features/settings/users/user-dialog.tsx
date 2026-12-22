import { useQueryClient } from "@tanstack/react-query";
import { useRouteContext, useRouter } from "@tanstack/react-router";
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
import { authStateQuery } from "@/features/auth/auth-state-query";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import {
  createUserInputSchema,
  userInputSchema,
  USER_ROLES,
  type UserInput,
} from "@/lib/schemas/users";

export const ROLE_LABELS = {
  superadmin: "Superadmin (everything, incl. instance settings)",
  admin: "Admin (creates websites, manages users)",
  viewer: "Viewer (only websites shared with them)",
} as const;

interface Props {
  user?: { id: string; name: string; email: string; role: UserInput["role"] };
  /** Roles the current user may grant. */
  canGrantSuperadmin: boolean;
  trigger: ReactElement;
}

export function UserDialog({ user, canGrantSuperadmin, trigger }: Props) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();
  const { user: me } = useRouteContext({ from: "/_authed" });
  // Your own email and password change on the Profile page, which asks for the current password.
  const self = user?.id === me.id;
  // Only a superadmin may change another user's email or password; the server enforces it too.
  const credentialsLocked = self || (!!user && me.role !== "superadmin");
  const form = useAppForm({
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
      role: user?.role ?? "viewer",
      password: "",
    },
    // Create only narrows password to non-empty, so both validate the same form shape.
    validators: {
      onSubmit: (user
        ? userInputSchema
        : createUserInputSchema) as typeof userInputSchema,
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        if (user) {
          await client.users.update({ ...value, id: user.id });
        } else {
          await client.users.create({ ...value });
        }

        // Never keep a typed password around once it has been used.
        formApi.reset();
        await queryClient.invalidateQueries({ queryKey: orpc.users.key() });

        if (self) {
          // The sidebar and role checks read the signed-in user from the route context.
          await queryClient.invalidateQueries(authStateQuery);
          await router.invalidate();
        }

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
        // Fresh values from the current user on every open; nothing typed earlier survives.
        form.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? "Edit user" : "Add user"}</DialogTitle>
          <DialogDescription>
            {self
              ? "Change your own email and password under Profile."
              : credentialsLocked
                ? "Only a superadmin can change another user's email or password."
                : user
                  ? "Leave the password empty to keep it. Setting one signs the user out everywhere."
                  : "Share the initial password with them securely; they can change it under Profile."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(f) => <f.TextField label="Name" autoComplete="off" />}
          </form.AppField>
          <form.AppField name="email">
            {(f) => (
              <f.TextField
                label="Email"
                type="email"
                autoComplete="off"
                disabled={credentialsLocked}
              />
            )}
          </form.AppField>
          {!self && (
            <form.AppField name="role">
              {(f) => (
                <f.SelectField
                  label="Role"
                  options={USER_ROLES.filter(
                    (r) => canGrantSuperadmin || r !== "superadmin",
                  ).map((r) => ({
                    value: r,
                    label: ROLE_LABELS[r],
                  }))}
                />
              )}
            </form.AppField>
          )}
          {!credentialsLocked && (
            <form.AppField name="password">
              {(f) => (
                <f.PasswordField
                  label={user ? "New password (optional)" : "Password"}
                  autoComplete="new-password"
                  strength
                />
              )}
            </form.AppField>
          )}
          <form.AppForm>
            <form.SubmitButton>
              {user ? "Save user" : "Add user"}
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </DialogContent>
    </Dialog>
  );
}
