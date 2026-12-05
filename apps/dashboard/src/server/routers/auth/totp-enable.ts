import { users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { totpEnableInputSchema } from "@/lib/schemas/auth";
import { checkCurrentPassword } from "../../auth/password";
import { consumeSecondFactor } from "../../auth/second-factor";
import { generateBackupCodes, hashBackupCode } from "../../auth/totp";
import { authedProcedure } from "../../orpc";

/**
 * Needs the password too, so a hijacked session can't lock the owner out behind a new 2FA.
 * Returns one-time backup codes; they are never shown again.
 */
export const totpEnable = authedProcedure
  .input(totpEnableInputSchema)
  .handler(async ({ input, context }) => {
    const user = await checkCurrentPassword(context, input.password);

    if (!user) {
      throw new ORPCError("BAD_REQUEST", { message: "Password is incorrect" });
    }

    if (!user.totpSecretEncrypted || user.totpEnabled) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Start two-factor setup first",
      });
    }

    // Claims the code's time step, so the code just typed can't also sign in a second time.
    if (!(await consumeSecondFactor(context, user, input.code))) {
      throw new ORPCError("BAD_REQUEST", {
        message: "That code did not match. Try again.",
      });
    }

    const backupCodes = generateBackupCodes();

    await context.db
      .update(users)
      .set({
        totpEnabled: true,
        backupCodesHash: backupCodes.map(hashBackupCode),
      })
      .where(eq(users.id, user.id));

    return { backupCodes };
  });
