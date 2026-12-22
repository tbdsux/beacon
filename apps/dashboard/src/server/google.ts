import { systemSettings, withGoogle, type Db } from "@beacon/db-postgres";
import type { GoogleService } from "@beacon/shared";
import {
  decryptSecret,
  googleApp,
  GoogleError,
  revokeGoogleToken,
  type GoogleApi,
} from "@beacon/shared/server";
import { ORPCError } from "@orpc/server";
import { env } from "./env";

/** Registered at Google by the superadmin, so it must be built the same way everywhere. */
export const googleRedirectUri = () =>
  `${env().APP_URL.replace(/\/+$/, "")}/api/google/callback`;

/** The instance's OAuth client, or null while a superadmin has not set it up. */
export async function loadGoogleApp(db: Db) {
  const [settings] = await db.select().from(systemSettings);

  return googleApp(settings, env().AUTH_SECRET);
}

/** Calls Google for a website; what goes wrong there becomes an error the person can act on. */
export async function callGoogle<T>(
  db: Db,
  websiteId: string,
  service: GoogleService,
  call: (api: GoogleApi) => Promise<T>,
): Promise<T> {
  try {
    return await withGoogle(
      { db, authSecret: env().AUTH_SECRET },
      websiteId,
      service,
      call,
    );
  } catch (error) {
    if (error instanceof GoogleError) {
      throw new ORPCError("BAD_REQUEST", {
        message:
          error.kind === "reconnect"
            ? "Beacon's access to Google was revoked or has expired. Connect Google again."
            : error.message,
      });
    }

    throw error;
  }
}

/** Revokes deleted connections at Google. False when one could not be revoked. */
export async function revokeGoogleTokens(
  connections: { refreshTokenEncrypted: string }[],
): Promise<boolean> {
  const results = await Promise.allSettled(
    connections.map(async (c) =>
      revokeGoogleToken(
        decryptSecret(c.refreshTokenEncrypted, env().AUTH_SECRET),
      ),
    ),
  );

  return results.every((r) => r.status === "fulfilled");
}
