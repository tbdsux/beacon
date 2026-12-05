import { systemSettings } from "@beacon/db-postgres";
import { isEmailConfigured, sendMail } from "@beacon/shared/server";
import { ORPCError } from "@orpc/server";
import { env } from "../../env";
import { superadminProcedure } from "../../orpc";

/** Sends synchronously so SMTP errors (bad login, TLS mismatch) show up right in the form. */
export const testEmail = superadminProcedure.handler(async ({ context }) => {
  const [settings] = await context.db.select().from(systemSettings);

  if (!settings || !isEmailConfigured(settings)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Save an SMTP host and sender first",
    });
  }

  try {
    await sendMail(settings, env().AUTH_SECRET, {
      to: context.user.email,
      subject: `Test email from ${settings.instanceName}`,
      text: "SMTP is set up. Beacon can now send digests and alerts by email.",
    });
  } catch (error) {
    throw new ORPCError("BAD_REQUEST", {
      message: `SMTP error: ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  return { sentTo: context.user.email };
});
