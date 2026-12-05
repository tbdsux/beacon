import { systemSettings, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { count, eq, sql } from "drizzle-orm";
import { setupAdminInputSchema } from "@/lib/schemas/auth";
import { hashPassword } from "../../auth/password";
import { createSession, sessionCookie, toSafeUser } from "../../auth/session";
import { markSetupCompleted } from "../../auth/setup";
import { setupOnlyProcedure } from "../../orpc";

const SETUP_LOCK_ID = 7_302_452;

export const setupAdmin = setupOnlyProcedure
  .input(setupAdminInputSchema)
  .handler(async ({ input, context }) => {
    const passwordHash = await hashPassword(input.password);

    const result = await context.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${SETUP_LOCK_ID})`);

      const [existing] = await tx.select({ n: count() }).from(users);

      if ((existing?.n ?? 0) > 0) {
        throw new ORPCError("FORBIDDEN", {
          message: "Setup has already been completed",
        });
      }

      const [user] = await tx
        .insert(users)
        .values({
          email: input.email,
          name: input.name,
          passwordHash,
          role: "superadmin",
        })
        .returning();

      if (!user) {
        throw new ORPCError("INTERNAL_SERVER_ERROR");
      }

      await tx
        .update(systemSettings)
        .set({ setupCompleted: true, instanceName: input.instanceName })
        .where(eq(systemSettings.id, 1));

      const session = await createSession(tx, user.id, context);

      return { user, session };
    });

    markSetupCompleted();
    context.resHeaders.append(
      "set-cookie",
      sessionCookie(result.session.token, result.session.expiresAt),
    );

    return toSafeUser(result.user);
  });
