import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc-client";

/** A website's Google connection and linked property; follows a running sync. */
export function useSearchConsole(websiteId: string) {
  const google = useQuery(
    orpc.google.status.queryOptions({ input: { websiteId } }),
  );
  const link = useQuery({
    ...orpc.searchConsole.status.queryOptions({ input: { websiteId } }),
    refetchInterval: (q) => (q.state.data?.progress != null ? 3000 : false),
  });

  return {
    google: google.data,
    /** Null while no property is linked, undefined while loading. */
    link: link.data,
    error:
      (google.data ? null : google.error) ??
      (link.data === undefined ? link.error : null),
  };
}
