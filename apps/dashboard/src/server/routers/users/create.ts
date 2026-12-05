import { users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { createUserInputSchema } from "@/lib/schemas/users";
import { hashPassword } from "../../auth/password";
import { adminProcedure } from "../../orpc";
import { hasPgCode } from "../../pg-error";
import { assertCanAssign } from "./_guard";

export const create = adminProcedure
  .input(createUserInputSchema)
  .handler(async ({ input, context }) => {
    assertCanAssign(context.user, input.role);

    const passwordHash = await hashPassword(input.password);

    try {
      const [user] = await context.db
        .insert(users)
        .values({
          name: input.name,
          email: input.email,
          role: input.role,
          passwordHash,
        })
        .returning({ id: users.id });

      return user!;
    } catch (error) {
      if (hasPgCode(error, "23505")) {
        throw new ORPCError("CONFLICT", {
          message: "A user with this email already exists",
        });
      }

      throw error;
    }
  });
