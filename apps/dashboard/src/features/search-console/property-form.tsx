import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useGoogleStatusRefresh } from "@/features/google/google-connection";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";
import { propertyLabel } from "./property-label";

/** Picks which of the account's Search Console properties belongs to the website. */
export function PropertyForm({
  websiteId,
  linked,
}: {
  websiteId: string;
  linked: string | null;
}) {
  const queryClient = useQueryClient();
  const [siteUrl, setSiteUrl] = useState(linked);
  const sites = useQuery(
    orpc.searchConsole.sites.queryOptions({ input: { websiteId } }),
  );

  useGoogleStatusRefresh(sites.error);

  const save = useMutation(
    orpc.searchConsole.link.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: orpc.searchConsole.key(),
        });
        toast.success("Reading your search history from Google");
      },
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  if (!sites.data) {
    return sites.isError ? (
      <QueryError error={sites.error} />
    ) : (
      <Skeleton className="h-16" />
    );
  }

  if (sites.data.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        This Google account can&apos;t read any Search Console property. Add the
        site at search.google.com/search-console, or connect another account.
      </p>
    );
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor="search-property">Property</Label>
      <div className="flex gap-2">
        <Select
          value={siteUrl}
          items={Object.fromEntries(
            sites.data.map((s) => [s, propertyLabel(s)]),
          )}
          onValueChange={setSiteUrl}
        >
          <SelectTrigger id="search-property" className="min-w-0 flex-1">
            <SelectValue placeholder="Select…" />
          </SelectTrigger>
          <SelectContent>
            {sites.data.map((s) => (
              <SelectItem key={s} value={s}>
                {propertyLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          disabled={!siteUrl || siteUrl === linked || save.isPending}
          onClick={() => siteUrl && save.mutate({ websiteId, siteUrl })}
        >
          {linked ? "Change" : "Use property"}
        </Button>
      </div>
      {linked && siteUrl !== linked && (
        <p className="text-muted-foreground text-xs">
          Changing the property deletes the keywords stored for the current one.
        </p>
      )}
    </div>
  );
}
