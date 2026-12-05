import { users, type Db } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, count, eq, ne, sql } from "drizzle-orm";
import type { SafeUser } from "../../auth/session";

type Role = SafeUser["role"];

/** Admins manage admins and viewers; only a superadmin can touch or grant superadmin. */
export function assertCanAssign(actor: SafeUser, ...roles: Role[]): void {
  if (actor.role !== "superadmin" && roles.includes("superadmin")) {
    throw new ORPCError("FORBIDDEN", {
      message: "Only a superadmin can manage superadmins",
    });
  }
}

/**
 * Admins may only change a viewer's name and role. A new email or password is a takeover, and
 * viewers can hold site rights (ownership, site-admin) the acting admin lacks.
 */
export function assertCanEdit(
  actor: SafeUser,
  target: { role: Role; email: string },
  input: { email: string; password: string },
): void {
  if (actor.role === "superadmin") {
    return;
  }

  if (target.role !== "viewer") {
    throw new ORPCError("FORBIDDEN", {
      message: "Only a superadmin can edit admins",
    });
  }

  if (input.email !== target.email || input.password) {
    throw new ORPCError("FORBIDDEN", {
      message: "Only a superadmin can change another user's email or password",
    });
  }
}

const SUPERADMIN_LOCK_ID = 7_302_453;

/**
 * Run inside the transaction that demotes or deletes `targetId`. The lock serializes such
 * changes, so two superadmins removing each other can't leave none.
 */
export async function assertOtherSuperadminRemains(
  tx: Pick<Db, "execute" | "select">,
  targetId: string,
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${SUPERADMIN_LOCK_ID})`);

  const [others] = await tx
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, "superadmin"), ne(users.id, targetId)));

  if ((others?.n ?? 0) === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "At least one superadmin must remain",
    });
  }
}
