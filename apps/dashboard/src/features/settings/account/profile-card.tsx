import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { errorMessage } from "@/lib/errors";
import { client } from "@/lib/orpc-client";
import { updateProfileInputSchema } from "@/lib/schemas/auth";
import type { SafeUser } from "@/server/auth/session";

export function ProfileCard({
  user,
  onChanged,
}: {
  user: SafeUser;
  onChanged: () => void;
}) {
  const form = useAppForm({
    defaultValues: { name: user.name, email: user.email, currentPassword: "" },
    validators: { onSubmit: updateProfileInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.auth.updateProfile(value);
        formApi.setFieldValue("currentPassword", "");
        toast.success("Profile updated");
        onChanged();
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          Your name and the email you sign in with.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(f) => <f.TextField label="Name" autoComplete="name" />}
          </form.AppField>
          <form.AppField name="email">
            {(f) => (
              <f.TextField label="Email" type="email" autoComplete="email" />
            )}
          </form.AppField>
          <form.Subscribe
            selector={(s) => s.values.email.trim().toLowerCase() !== user.email}
          >
            {(emailChanged) =>
              emailChanged && (
                <form.AppField name="currentPassword">
                  {(f) => (
                    <f.PasswordField
                      label="Current password"
                      description="Required to change your email."
                    />
                  )}
                </form.AppField>
              )
            }
          </form.Subscribe>
          <form.AppForm>
            <form.SubmitButton className="w-fit">
              Save profile
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}
