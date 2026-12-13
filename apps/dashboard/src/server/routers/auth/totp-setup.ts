import { systemSettings, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { generateSecret, otpauthUri } from "@tbdhdev/auth-otp";
import { eq } from "drizzle-orm";
import { toDataURL } from "qrcode";
import { encryptSecret } from "../../auth/totp";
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
  const secret = generateSecret();

  await context.db
    .update(users)
    .set({ totpSecretEncrypted: encryptSecret(secret) })
    .where(eq(users.id, context.user.id));

  const uri = otpauthUri({
    secret,
    issuer: settings?.instanceName ?? "Beacon",
    account: context.user.email,
  });

  return {
    secret,
    uri,
    qrDataUrl: await toDataURL(uri),
  };
});
