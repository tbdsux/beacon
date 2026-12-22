import { invites, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { createInviteInputSchema } from "@/lib/schemas/invites";
import { adminProcedure } from "../../orpc";
import { assertCanAssign } from "../users/_guard";
import { deliverInvite } from "./_deliver";
import { manageableWebsiteIds } from "./_rights";
import { newInviteToken } from "./_token";

/** Grants what `users.create` and `users.setWebsiteRole` would, so it asks for the same rights. */
export const create = adminProcedure
  .input(createInviteInputSchema)
  .handler(async ({ input, context }) => {
    assertCanAssign(context.user, input.role);

    const manageable = await manageableWebsiteIds(context.db, context.user);

    if (input.websites.some((w) => !manageable.has(w.websiteId))) {
      throw new ORPCError("NOT_FOUND", { message: "Website not found" });
    }

    const email = input.email || null;

    // Admins see every account under Users, so this tells them nothing new.
    if (
      email &&
      (await context.db.query.users.findFirst({
        where: eq(users.email, email),
      }))
    ) {
      throw new ORPCError("CONFLICT", {
        message: "A user with this email already exists",
      });
    }

    const { token, columns } = newInviteToken();

    await context.db.insert(invites).values({
      ...columns,
      email,
      role: input.role,
      websites: input.websites,
      invitedBy: context.user.id,
    });

    return deliverInvite(context.db, context.user.name, email, token);
  });
