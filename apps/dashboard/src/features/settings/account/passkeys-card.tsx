import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useAppForm } from "@/components/form/use-app-form";
import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { passkeyAddInputSchema } from "@/lib/schemas/auth";

export function PasskeysCard() {
  const queryClient = useQueryClient();
  const passkeys = useQuery(orpc.auth.listPasskeys.queryOptions());
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.auth.listPasskeys.key() });
  const remove = useMutation(
    orpc.auth.deletePasskey.mutationOptions({
      onSuccess: refresh,
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const form = useAppForm({
    defaultValues: { name: "", password: "" },
    validators: { onSubmit: passkeyAddInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        const options = await client.auth.passkeyRegisterOptions({
          password: value.password,
        });
        const credential = (await navigator.credentials.create({
          publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
        })) as PublicKeyCredential;

        await client.auth.passkeyRegister({
          name: value.name,
          challenge: options.challenge,
          response: credential.toJSON() as RegistrationResponseJSON,
        });
        formApi.reset();
        toast.success("Passkey added");
        await refresh();
      } catch (error) {
        // Closing the browser's passkey prompt is not worth a toast.
        if (!(
          error instanceof DOMException && error.name === "NotAllowedError"
        )) {
          toast.error(errorMessage(error));
        }
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Passkeys</CardTitle>
        <CardDescription>
          Sign in with your fingerprint, face or device PIN instead of a
          password and two-factor code.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {!passkeys.data ? (
          passkeys.isError ? (
            <QueryError error={passkeys.error} />
          ) : (
            <Skeleton className="h-16" />
          )
        ) : (
          passkeys.data.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Added</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {passkeys.data.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        {p.name}
                        {p.backedUp && (
                          <Badge variant="secondary">Synced</Badge>
                        )}
                      </span>
                    </TableCell>
                    <TableCell>
                      {new Date(p.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <ConfirmDialog
                        trigger={
                          <Button variant="outline" size="sm">
                            Remove
                          </Button>
                        }
                        title={`Remove "${p.name}"?`}
                        description="You can no longer sign in with this passkey. Delete it from your device or password manager too."
                        action="Remove passkey"
                        onConfirm={() => remove.mutateAsync({ id: p.id })}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        )}
        <form
          className="grid gap-4 sm:grid-cols-2 sm:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(f) => (
              <f.TextField label="Passkey name" placeholder="Work laptop" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(f) => <f.PasswordField label="Current password" />}
          </form.AppField>
          <form.AppForm>
            <form.SubmitButton className="w-fit">Add passkey</form.SubmitButton>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}
