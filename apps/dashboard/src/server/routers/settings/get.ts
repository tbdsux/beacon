import { systemSettings } from "@beacon/db-postgres";
import { superadminProcedure } from "../../orpc";

/** The SMTP password never leaves the server; the form only learns whether one is saved. */
export const get = superadminProcedure.handler(async ({ context }) => {
  const [row] = await context.db.select().from(systemSettings);
  const { smtpPasswordEncrypted, ...settings } = row!;

  return { ...settings, smtpPasswordSet: smtpPasswordEncrypted !== null };
});
