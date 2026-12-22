import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { AppRouter } from "@/server/routers/_app";
import { SHARE_TOKEN_HEADER } from "./schemas/sharing";

// Wrong passwords answer UNAUTHORIZED too; from any other call it means the session is gone.
const CREDENTIAL_CHECKS = new Set(["auth.login", "share.unlock"]);
let sessionExpired = () => {};

/** Set by the router. Runs for every call: queries, mutations and forms calling `client` directly. */
export function onSessionExpired(handler: () => void): void {
  sessionExpired = handler;
}

let shareToken: string | undefined;

/** Kept in memory only and sent with every call; undefined keeps the current one. */
export function setShareToken(token: string | undefined): void {
  shareToken = token ?? shareToken;
}

// Data is fetched from the browser only; SSR renders loading states (no server code in the client bundle).
// No `origin`: the browser resolves the path against the page.
const link = new RPCLink({
  url: "/api/rpc",
  headers: (): Record<string, string> =>
    shareToken ? { [SHARE_TOKEN_HEADER]: shareToken } : {},
  interceptors: [
    async (options) => {
      try {
        return await options.next();
      } catch (error) {
        if (
          error instanceof ORPCError &&
          error.code === "UNAUTHORIZED" &&
          !CREDENTIAL_CHECKS.has(options.path.join("."))
        ) {
          sessionExpired();
        }

        throw error;
      }
    },
  ],
});

export const client: RouterClient<AppRouter> = createORPCClient(link);
export const orpc = createTanstackQueryUtils(client);
