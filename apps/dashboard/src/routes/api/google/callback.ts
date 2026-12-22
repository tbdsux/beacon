import { googleConnections } from "@beacon/db-postgres";
import {
  encryptSecret,
  exchangeGoogleCode,
  GoogleError,
} from "@beacon/shared/server";
import { ORPCError } from "@orpc/server";
import { createFileRoute } from "@tanstack/react-router";
import { consumeGoogleState } from "@/server/auth/google-oauth";
import { resolveSession, toSafeUser } from "@/server/auth/session";
import { requireWebsite } from "@/server/auth/website-access";
import { env } from "@/server/env";
import { googleRedirectUri, loadGoogleApp } from "@/server/google";
import { findLink, startSync } from "@/server/routers/search-console/_link";
import { getServices } from "@/server/services";

/** Google sends the browser here after the consent screen; it ends where the sign-in is used. */
export const Route = createFileRoute("/api/google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { db, redis, queues } = getServices();
        const params = new URL(request.url).searchParams;
        const auth = await resolveSession(db, request);
        const pending = auth
          ? await consumeGoogleState(
              redis,
              auth.sessionId,
              params.get("state") ?? "",
            )
          : null;
        // resolveSession may have just extended the session; every answer carries its new cookie.
        const reply = (body: string | null, status: number, to?: string) => {
          const headers = new Headers(to ? { location: to } : {});

          if (auth?.setCookie) {
            headers.append("set-cookie", auth.setCookie);
          }

          return new Response(body, { status, headers });
        };

        if (!auth || !pending) {
          return reply(
            "This Google sign-in has expired or was already used. Go back to the website's settings and connect again.",
            400,
          );
        }

        const { websiteId, service, codeVerifier } = pending;
        const back = (result: "connected" | "denied" | "failed") =>
          reply(
            null,
            302,
            `/websites/${websiteId}?tab=${service === "search_console" ? "search" : "settings"}&google=${result}`,
          );
        const code = params.get("code");

        if (!code) {
          return back("denied");
        }

        try {
          // Again, not only when the sign-in started: access may be gone by now.
          await requireWebsite(
            { db, user: toSafeUser(auth.user) },
            websiteId,
            "manage",
          );

          const app = await loadGoogleApp(db);

          if (!app) {
            return back("failed");
          }

          const connection = {
            refreshTokenEncrypted: encryptSecret(
              await exchangeGoogleCode(app, {
                service,
                code,
                codeVerifier,
                redirectUri: googleRedirectUri(),
              }),
              env().AUTH_SECRET,
            ),
            needsReconnect: false,
            createdBy: auth.user.id,
          };

          await db
            .insert(googleConnections)
            .values({ websiteId, service, ...connection })
            .onConflictDoUpdate({
              target: [googleConnections.websiteId, googleConnections.service],
              set: connection,
            });
        } catch (error) {
          if (error instanceof ORPCError) {
            return reply("Website not found", 404);
          }

          if (error instanceof GoogleError) {
            console.error("google sign-in failed:", error.kind, error.message);

            return back("failed");
          }

          throw error;
        }

        const link =
          service === "search_console"
            ? await findLink(db, websiteId)
            : undefined;

        // Reconnected: catch up on the days that were missed.
        if (link) {
          await startSync({ db, queues }, link.id);
        }

        return back("connected");
      },
    },
  },
});
