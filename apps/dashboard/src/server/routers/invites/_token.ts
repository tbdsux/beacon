import { randomBytes } from "node:crypto";
import type { invites, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { INVITE_DAYS } from "@/lib/schemas/invites";
import { hashToken } from "../../auth/api-key";
import { toSafeUser, type SafeUser } from "../../auth/session";
import { assertCanAssign } from "../users/_guard";

/** A link's secret and the columns that go with it. Only the hash is stored. */
export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");

  return {
    token,
    columns: {
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    },
  };
}

/** The same answer for every dead link, so it tells nothing about accounts or earlier invites. */
export function invalidInvite() {
  return new ORPCError("NOT_FOUND", {
    message:
      "This invite link no longer works. It has expired, been used or been revoked. Ask for a new one.",
  });
}

/**
 * The invite if it can be accepted right now, with its inviter. The inviter must still be allowed
 * to create a user with this role, as in `users.create`.
 */
export function assertUsable<
  T extends typeof invites.$inferSelect & {
    inviter: typeof users.$inferSelect;
  },
>(invite: T | undefined): { invite: T; inviter: SafeUser } {
  if (!invite || invite.expiresAt <= new Date()) {
    throw invalidInvite();
  }

  const inviter = toSafeUser(invite.inviter);

  if (inviter.role === "viewer") {
    throw invalidInvite();
  }

  try {
    assertCanAssign(inviter, invite.role);
  } catch {
    throw invalidInvite();
  }

  return { invite, inviter };
}
