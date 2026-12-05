import { users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { passwordConfirmInputSchema } from "@/lib/schemas/auth";
import { checkCurrentPassword } from "../../auth/password";
import { authedProcedure } from "../../orpc";

export const totpDisable = authedProcedure
  .input(passwordConfirmInputSchema)
  .handler(async ({ input, context }) => {
    if (!(await checkCurrentPassword(context, input.password))) {
      throw new ORPCError("BAD_REQUEST", { message: "Password is incorrect" });
    }

    await context.db
      .update(users)
      .set({
        totpEnabled: false,
        totpSecretEncrypted: null,
        backupCodesHash: [],
      })
      .where(eq(users.id, context.user.id));

    return { ok: true };
  });
