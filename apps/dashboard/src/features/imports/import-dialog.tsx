import type { ImportSource } from "@beacon/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  GoogleConnectButton,
  GoogleDisconnectButton,
  GoogleNotConfigured,
  useGoogleStatusRefresh,
} from "@/features/google/google-connection";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { MAX_UPLOAD_BYTES, umamiFormSchema } from "@/lib/schemas/imports";
import { IMPORT_SOURCE_LABELS } from "./import-sources";

interface SourceProps {
  websiteId: string;
  onStarted: () => Promise<void>;
}

/** Picks a source and starts the import; progress shows in the card behind the dialog. */
export function ImportDialog({
  websiteId,
  trigger,
}: {
  websiteId: string;
  trigger: ReactElement;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<ImportSource>("ga4");
  const onStarted = async () => {
    await queryClient.invalidateQueries({ queryKey: orpc.imports.key() });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import history</DialogTitle>
          <DialogDescription>
            Daily totals only: no visitor data comes along, and nothing changes
            in the other tool.
          </DialogDescription>
        </DialogHeader>
        <Tabs
          value={source}
          onValueChange={(v) => setSource(v as ImportSource)}
        >
          <TabsList className="w-full">
            {(["ga4", "plausible", "umami"] as const).map((s) => (
              <TabsTrigger key={s} value={s}>
                {IMPORT_SOURCE_LABELS[s]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="ga4" className="pt-3">
            <Ga4Source websiteId={websiteId} onStarted={onStarted} />
          </TabsContent>
          <TabsContent value="plausible" className="pt-3">
            <PlausibleSource websiteId={websiteId} onStarted={onStarted} />
          </TabsContent>
          <TabsContent value="umami" className="pt-3">
            <UmamiSource websiteId={websiteId} onStarted={onStarted} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function Ga4Source({ websiteId, onStarted }: SourceProps) {
  const google = useQuery(
    orpc.google.status.queryOptions({ input: { websiteId } }),
  );

  if (!google.data) {
    return google.isError ? (
      <QueryError error={google.error} />
    ) : (
      <Skeleton className="h-24" />
    );
  }

  if (!google.data.configured) {
    return <GoogleNotConfigured />;
  }

  if (google.data.analytics !== "connected") {
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-muted-foreground text-sm">
          {google.data.analytics === "reconnect"
            ? "Beacon's access to Google Analytics was revoked or has expired."
            : "Beacon asks Google for read-only access to Analytics and uses it for this website only."}
        </p>
        <GoogleConnectButton websiteId={websiteId} service="analytics">
          {google.data.analytics === "reconnect"
            ? "Reconnect Google Analytics"
            : "Connect Google Analytics"}
        </GoogleConnectButton>
      </div>
    );
  }

  return <Ga4PropertyForm websiteId={websiteId} onStarted={onStarted} />;
}

function Ga4PropertyForm({ websiteId, onStarted }: SourceProps) {
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const properties = useQuery(
    orpc.imports.ga4Properties.queryOptions({ input: { websiteId } }),
  );

  useGoogleStatusRefresh(properties.error);

  const start = useMutation(
    orpc.imports.create.mutationOptions({
      onSuccess: onStarted,
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const options = Object.fromEntries(
    (properties.data ?? []).map((p) => [
      p.id,
      `${p.name || p.id} (${[p.account, p.id].filter(Boolean).join(", ")})`,
    ]),
  );

  return (
    <div className="grid gap-4">
      {properties.isError && <QueryError error={properties.error} />}
      {properties.isPending && <Skeleton className="h-16" />}
      {properties.data?.length === 0 && (
        <p className="text-muted-foreground text-sm">
          This Google account can&apos;t read any Google Analytics 4 property.
        </p>
      )}
      {properties.data && properties.data.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="ga4-property">Property</Label>
          <Select
            value={propertyId}
            items={options}
            onValueChange={setPropertyId}
          >
            <SelectTrigger id="ga4-property" className="w-full">
              <SelectValue placeholder="Select…" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(options).map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <GoogleDisconnectButton websiteId={websiteId} service="analytics" />
        <Button
          disabled={!propertyId || start.isPending}
          onClick={() =>
            propertyId && start.mutate({ source: "ga4", websiteId, propertyId })
          }
        >
          {start.isPending ? "Please wait…" : "Start import"}
        </Button>
      </div>
    </div>
  );
}

async function uploadExport(websiteId: string, file: File) {
  const response = await fetch(
    `/api/imports/plausible?${new URLSearchParams({ websiteId, name: file.name }).toString()}`,
    { method: "POST", body: file },
  );

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;

    throw new Error(
      body?.message ??
        (response.status === 413
          ? "The file is too large for the server"
          : "The upload failed. Try again."),
    );
  }
}

function PlausibleSource({ websiteId, onStarted }: SourceProps) {
  const [file, setFile] = useState<File | null>(null);
  const upload = useMutation({
    mutationFn: (chosen: File) => uploadExport(websiteId, chosen),
    onSuccess: onStarted,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const tooLarge = file !== null && file.size > MAX_UPLOAD_BYTES;
  const submit = (e: FormEvent) => {
    e.preventDefault();

    if (file && !tooLarge) {
      upload.mutate(file);
    }
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor="plausible-file">Export file</Label>
        <Input
          id="plausible-file"
          type="file"
          accept=".zip,application/zip"
          aria-invalid={tooLarge}
          aria-describedby="plausible-file-help"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <p
          id="plausible-file-help"
          className={
            tooLarge
              ? "text-destructive text-xs"
              : "text-muted-foreground text-xs"
          }
        >
          {tooLarge
            ? `The file is larger than ${MAX_UPLOAD_BYTES / 1024 ** 2} MB.`
            : "In Plausible, open the site's settings, then Imports & Exports, and export the data. Choose the zip as you got it."}
        </p>
      </div>
      <Button
        type="submit"
        className="justify-self-end"
        disabled={!file || tooLarge || upload.isPending}
      >
        {upload.isPending ? "Uploading…" : "Start import"}
      </Button>
    </form>
  );
}

function UmamiSource({ websiteId, onStarted }: SourceProps) {
  const form = useAppForm({
    defaultValues: { url: "", umamiWebsiteId: "", apiKey: "" },
    validators: { onSubmit: umamiFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.imports.create({ source: "umami", websiteId, ...value });
        await onStarted();
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="url">
        {(f) => (
          <f.TextField
            label="Umami address"
            type="url"
            placeholder="https://cloud.umami.is"
            description="Your Umami must be reachable from the internet over HTTPS."
          />
        )}
      </form.AppField>
      <form.AppField name="umamiWebsiteId">
        {(f) => (
          <f.TextField
            label="Website ID"
            className="font-mono"
            autoComplete="off"
            description="In Umami, under Settings → Websites → Edit."
          />
        )}
      </form.AppField>
      <form.AppField name="apiKey">
        {(f) => (
          <f.PasswordField
            label="API key"
            autoComplete="off"
            description="In Umami, under Settings → API keys (version 3.4 or later). Stored encrypted and deleted when the import is done."
          />
        )}
      </form.AppField>
      <form.AppForm>
        <form.SubmitButton className="justify-self-end">
          Start import
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
