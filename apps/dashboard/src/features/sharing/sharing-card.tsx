import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { useAppForm } from "@/components/form/use-app-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyBlock } from "@/features/websites/copy-block";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";

const schema = z.object({
  enabled: z.boolean(),
  requirePassword: z.boolean(),
  password: z.string().max(200),
});

export function SharingCard({
  website,
}: {
  website: {
    id: string;
    publicShareId: string | null;
    hasSharePassword: boolean;
  };
}) {
  const queryClient = useQueryClient();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const form = useAppForm({
    defaultValues: {
      enabled: website.publicShareId !== null,
      requirePassword: website.hasSharePassword,
      password: "",
    },
    validators: {
      onSubmit: schema.refine(
        (v) =>
          !v.enabled ||
          !v.requirePassword ||
          (website.hasSharePassword && v.password === "") ||
          v.password.length >= 6,
        { message: "Use at least 6 characters", path: ["password"] },
      ),
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.websites.updateSharing({
          websiteId: website.id,
          enabled: value.enabled,
          // Disabling drops the password server-side, so a half-typed one is not sent.
          password: !value.enabled
            ? undefined
            : !value.requirePassword
              ? ""
              : value.password || undefined,
        });
        await queryClient.invalidateQueries({ queryKey: orpc.websites.key() });
        formApi.setFieldValue("password", "");
        toast.success("Sharing updated");
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });
  const shareUrl = website.publicShareId
    ? `${origin}/share/${website.publicShareId}`
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Public dashboard & badge</CardTitle>
        <CardDescription>
          Share a read-only dashboard. Open (passwordless) shares also enable
          the view-count badge.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="enabled">
            {(f) => <f.SwitchField label="Enable share link" />}
          </form.AppField>
          <form.Subscribe selector={(s) => s.values.enabled}>
            {(enabled) =>
              enabled && (
                <>
                  <form.AppField name="requirePassword">
                    {(f) => <f.SwitchField label="Require a password" />}
                  </form.AppField>
                  <form.Subscribe selector={(s) => s.values.requirePassword}>
                    {(requirePassword) =>
                      requirePassword && (
                        <form.AppField name="password">
                          {(f) => (
                            <f.PasswordField
                              label={
                                website.hasSharePassword
                                  ? "New password (blank keeps current)"
                                  : "Password"
                              }
                              autoComplete="new-password"
                              strength
                            />
                          )}
                        </form.AppField>
                      )
                    }
                  </form.Subscribe>
                </>
              )
            }
          </form.Subscribe>
          <form.AppForm>
            <form.SubmitButton className="w-fit">
              Save sharing
            </form.SubmitButton>
          </form.AppForm>
        </form>
        {shareUrl && (
          <div className="grid gap-2">
            <CopyBlock label="share link" code={shareUrl} />
            <CopyBlock
              label="embed code"
              language="html"
              code={`<iframe src="${shareUrl}?embed=true" title="Website analytics" loading="lazy" style="width: 100%; height: 900px; border: 0"></iframe>`}
            />
            <p className="text-muted-foreground text-xs">
              The iframe shows the dashboard inside another page. It follows the
              visitor&apos;s light or dark mode; add{" "}
              <code>&amp;theme=light</code> or <code>&amp;theme=dark</code> to
              its address to match your page.
            </p>
            {!website.hasSharePassword && (
              <CopyBlock
                label="badge"
                language="html"
                code={`<img src="${origin}/api/v1/badge/${website.id}.svg" alt="views">`}
              />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
