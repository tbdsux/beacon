import { googleConnections, systemSettings } from "@beacon/db-postgres";
import { encryptSecret } from "@beacon/shared/server";
import { ORPCError } from "@orpc/server";
import { googleSettingsInputSchema } from "@/lib/schemas/settings";
import { env } from "../../env";
import { superadminProcedure } from "../../orpc";

/** An empty client ID turns Google off; an empty secret keeps the saved one. */
export const updateGoogle = superadminProcedure
  .input(googleSettingsInputSchema)
  .handler(async ({ input, context }) => {
    const [saved] = await context.db.select().from(systemSettings);
    const clientId = input.googleClientId || null;
    const changed = clientId !== saved!.googleClientId;

    // A saved secret belongs to the client ID it came with.
    if (
      clientId &&
      !input.googleClientSecret &&
      (changed || !saved!.googleClientSecretEncrypted)
    ) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Enter the client secret that belongs to this client ID",
      });
    }

    await context.db.transaction(async (tx) => {
      await tx.update(systemSettings).set({
        googleClientId: clientId,
        ...(!clientId
          ? { googleClientSecretEncrypted: null }
          : input.googleClientSecret
            ? {
                googleClientSecretEncrypted: encryptSecret(
                  input.googleClientSecret,
                  env().AUTH_SECRET,
                ),
              }
            : {}),
      });

      // Google ties refresh tokens to the client that asked for them.
      if (changed) {
        await tx.update(googleConnections).set({ needsReconnect: true });
      }
    });

    return { ok: true };
  });
