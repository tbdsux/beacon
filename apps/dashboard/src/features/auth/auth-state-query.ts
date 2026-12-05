import { queryOptions } from "@tanstack/react-query";
import { getAuthState } from "@/server/functions/auth-state";

export const authStateQuery = queryOptions({
  queryKey: ["auth-state"],
  queryFn: () => getAuthState(),
  staleTime: 60_000,
});
