import { systemSettings } from "@beacon/db-postgres";
import { googleRedirectUri } from "../../google";
import { superadminProcedure } from "../../orpc";

/** Saved secrets never leave the server; the forms only learn whether there is one. */
export const get = superadminProcedure.handler(async ({ context }) => {
  const [row] = await context.db.select().from(systemSettings);
  const { smtpPasswordEncrypted, googleClientSecretEncrypted, ...settings } =
    row!;

  return {
    ...settings,
    smtpPasswordSet: smtpPasswordEncrypted !== null,
    googleClientSecretSet: googleClientSecretEncrypted !== null,
    googleRedirectUri: googleRedirectUri(),
  };
});
