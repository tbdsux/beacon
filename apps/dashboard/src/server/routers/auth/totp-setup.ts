import { systemSettings, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { toDataURL } from "qrcode";
import { encryptSecret, newTotp } from "../../auth/totp";
import { authedProcedure } from "../../orpc";

/** Stores a pending secret; 2FA is only enabled after `totpEnable` verifies a code. */
export const totpSetup = authedProcedure.handler(async ({ context }) => {
  if (context.user.totpEnabled) {
    throw new ORPCError("CONFLICT", {
      message: "Two-factor authentication is already enabled",
    });
  }

  const [settings] = await context.db
    .select({ instanceName: systemSettings.instanceName })
    .from(systemSettings);
  const totp = newTotp(context.user.email, settings?.instanceName ?? "Beacon");

  await context.db
    .update(users)
    .set({ totpSecretEncrypted: encryptSecret(totp.secret.base32) })
    .where(eq(users.id, context.user.id));

  const uri = totp.toString();

  return {
    secret: totp.secret.base32,
    uri,
    qrDataUrl: await toDataURL(uri),
  };
});
