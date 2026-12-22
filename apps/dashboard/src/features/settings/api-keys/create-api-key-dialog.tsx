import { API_KEY_SCOPES } from "@beacon/shared";
import { Key01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { revalidateLogic } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { FieldErrors } from "@/components/form/field-errors";
import { useAppForm } from "@/components/form/use-app-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { CopyBlock } from "@/features/websites/copy-block";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { createApiKeyInputSchema } from "@/lib/schemas/api-keys";
import { McpSetup } from "./mcp-setup";

const SCOPE_HELP: Record<(typeof API_KEY_SCOPES)[number], string> = {
  "write:events": "Send server-side events to the ingest endpoint",
  "write:annotations": "Create deploy annotations (POST /api/v1/annotations)",
  "read:stats": "Read stats: AI agents (MCP) and GET /api/v1/stats",
};

export function CreateApiKeyDialog() {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{
    key: string;
    readsStats: boolean;
  } | null>(null);
  const queryClient = useQueryClient();
  const { user } = useRouteContext({ from: "/_authed" });
  const websites = useQuery(orpc.websites.list.queryOptions());
  const form = useAppForm({
    defaultValues: {
      name: "",
      websiteId: "",
      scopes: ["write:events"] as (typeof API_KEY_SCOPES)[number][],
      expiresIn: "never" as "30d" | "90d" | "1y" | "never",
    },
    // Checks on submit, then on every change, so fixing either field clears the cross-field error.
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: createApiKeyInputSchema.refine(
        (v) =>
          user.role !== "viewer" ||
          v.websiteId !== "" ||
          !v.scopes.some((s) => s.startsWith("write:")),
        {
          message: "Pick a website you manage for keys with write scopes",
          path: ["websiteId"],
        },
      ),
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        const { key } = await client.apiKeys.create(value);

        setCreated({ key, readsStats: value.scopes.includes("read:stats") });
        formApi.reset();
        await queryClient.invalidateQueries({ queryKey: orpc.apiKeys.key() });
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Every open starts from a blank form and never re-shows a created key.
        form.reset();
        setCreated(null);
      }}
    >
      <DialogTrigger render={<Button />}>
        <HugeiconsIcon strokeWidth={2} icon={Key01Icon} className="size-4" />{" "}
        Create API key
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {created ? "Copy your API key" : "Create API key"}
          </DialogTitle>
          <DialogDescription>
            {created
              ? "This is the only time the full key is shown. Store it as a secret."
              : "Keys are for servers, CI and AI agents. Never put them in browser code."}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="grid gap-3">
            <CopyBlock label="API key" code={created.key} />
            <CopyBlock
              label=".env line"
              code={`BEACON_API_KEY=${created.key}`}
            />
            {created.readsStats && (
              <>
                <h3 className="mt-2 text-sm font-medium">
                  Connect an AI agent
                </h3>
                <McpSetup apiKey={created.key} />
              </>
            )}
          </div>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.AppField name="name">
              {(f) => (
                <f.TextField label="Name" placeholder="Production server" />
              )}
            </form.AppField>
            <form.AppField name="websiteId">
              {(f) => (
                <f.SelectField
                  label="Website"
                  options={[
                    { value: "", label: "All my websites" },
                    ...(websites.data ?? []).map((w) => ({
                      value: w.id,
                      label: w.name,
                    })),
                  ]}
                />
              )}
            </form.AppField>
            <form.Field name="scopes">
              {(field) => (
                <fieldset
                  className="grid gap-2"
                  aria-describedby="api-key-scopes-error"
                >
                  <legend className="mb-1 text-sm font-medium">Scopes</legend>
                  {API_KEY_SCOPES.map((scope) => (
                    <div key={scope} className="flex items-start gap-2">
                      <Checkbox
                        id={`scope-${scope}`}
                        checked={field.state.value.includes(scope)}
                        onCheckedChange={(checked) =>
                          field.handleChange(
                            checked === true
                              ? [...field.state.value, scope]
                              : field.state.value.filter((s) => s !== scope),
                          )
                        }
                      />
                      <Label
                        htmlFor={`scope-${scope}`}
                        className="grid gap-0.5 font-normal"
                      >
                        <span className="font-mono text-xs">{scope}</span>
                        <span className="text-muted-foreground text-xs">
                          {SCOPE_HELP[scope]}
                        </span>
                      </Label>
                    </div>
                  ))}
                  <FieldErrors
                    id="api-key-scopes-error"
                    errors={field.state.meta.errors}
                  />
                </fieldset>
              )}
            </form.Field>
            <form.AppField name="expiresIn">
              {(f) => (
                <f.SelectField
                  label="Expires"
                  options={[
                    { value: "30d", label: "In 30 days" },
                    { value: "90d", label: "In 90 days" },
                    { value: "1y", label: "In 1 year" },
                    { value: "never", label: "Never" },
                  ]}
                />
              )}
            </form.AppField>
            <form.AppForm>
              <form.SubmitButton>Create key</form.SubmitButton>
            </form.AppForm>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
