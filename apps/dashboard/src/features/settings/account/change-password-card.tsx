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
import { changePasswordInputSchema } from "@/lib/schemas/auth";

export function ChangePasswordCard({ onChanged }: { onChanged: () => void }) {
  const form = useAppForm({
    defaultValues: { currentPassword: "", newPassword: "" },
    validators: { onSubmit: changePasswordInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.auth.changePassword(value);
        formApi.reset();
        toast.success("Password changed. Other sessions were signed out.");
        onChanged();
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          Changing it signs out every other session.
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
          <form.AppField name="currentPassword">
            {(f) => <f.PasswordField label="Current password" />}
          </form.AppField>
          <form.AppField name="newPassword">
            {(f) => (
              <f.PasswordField
                label="New password"
                autoComplete="new-password"
                strength
              />
            )}
          </form.AppField>
          <form.AppForm>
            <form.SubmitButton className="w-fit">
              Change password
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}
