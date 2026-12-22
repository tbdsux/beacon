import type { GoogleService } from "@beacon/shared";
import {
  createGoogleApi,
  decryptSecret,
  googleApp,
  GoogleError,
  type GoogleApi,
} from "@beacon/shared/server";
import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { googleConnections, systemSettings } from "./schema";

const connectionOf = (websiteId: string, service: GoogleService) =>
  and(
    eq(googleConnections.websiteId, websiteId),
    eq(googleConnections.service, service),
  );

/**
 * Runs `call` with a website's Google connection. When Google refuses the connection it is marked
 * for reconnecting, so the dashboard asks for it. Settings are read every time and apply at once.
 */
export async function withGoogle<T>(
  { db, authSecret }: { db: Db; authSecret: string },
  websiteId: string,
  service: GoogleService,
  call: (api: GoogleApi) => Promise<T>,
): Promise<T> {
  const [settings] = await db.select().from(systemSettings);
  const app = googleApp(settings, authSecret);

  if (!app) {
    throw new GoogleError(
      "rejected",
      "Google is not set up. A superadmin adds the OAuth client under Settings → Google.",
    );
  }

  const connection = await db.query.googleConnections.findFirst({
    where: connectionOf(websiteId, service),
  });

  if (!connection || connection.needsReconnect) {
    throw new GoogleError("reconnect", "Google is not connected");
  }

  try {
    return await call(
      createGoogleApi(
        app,
        decryptSecret(connection.refreshTokenEncrypted, authSecret),
      ),
    );
  } catch (error) {
    if (error instanceof GoogleError && error.kind === "reconnect") {
      // By id: a new connection made meanwhile stays good.
      await db
        .update(googleConnections)
        .set({ needsReconnect: true })
        .where(
          and(
            eq(googleConnections.id, connection.id),
            eq(
              googleConnections.refreshTokenEncrypted,
              connection.refreshTokenEncrypted,
            ),
          ),
        );
    }

    throw error;
  }
}
