import { systemSettings } from "@beacon/db-postgres";
import { encryptSecret } from "@beacon/shared/server";
import { emailSettingsInputSchema } from "@/lib/schemas/settings";
import { env } from "../../env";
import { superadminProcedure } from "../../orpc";

/** An empty host clears every SMTP field (email off); an empty password keeps the saved one. */
export const updateEmail = superadminProcedure
  .input(emailSettingsInputSchema)
  .handler(async ({ input, context }) => {
    const enabled = input.smtpHost !== "";
    const user = enabled ? input.smtpUser || null : null;
    const password = !user
      ? { smtpPasswordEncrypted: null }
      : input.smtpPassword
        ? {
            smtpPasswordEncrypted: encryptSecret(
              input.smtpPassword,
              env().AUTH_SECRET,
            ),
          }
        : {};

    await context.db.update(systemSettings).set({
      smtpHost: enabled ? input.smtpHost : null,
      smtpPort: input.smtpPort,
      smtpSecurity: input.smtpSecurity,
      smtpUser: user,
      mailFrom: enabled ? input.mailFrom : null,
      ...password,
    });

    return { ok: true };
  });
