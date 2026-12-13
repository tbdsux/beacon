import { ORPCError } from "@orpc/server";
import { PasskeyError, type Expected } from "@tbdhdev/auth-passkey";
import type { Redis } from "ioredis";
import { env } from "../env";

/** The relying party: passkeys only work on `APP_URL`'s hostname. */
export function relyingParty() {
  const url = new URL(env().APP_URL);

  return { rpId: url.hostname, origin: url.origin };
}

/** `purpose` binds a challenge to what it was issued for: `login`, or `register:<userId>`. */
export async function saveChallenge(
  redis: Redis,
  challenge: string,
  purpose: string,
) {
  await redis.set(`passkey:${challenge}`, purpose, "EX", 300);
}

/** Single use: the challenge is gone after this, whether verification passes or not. */
export async function takeChallenge(
  redis: Redis,
  challenge: string,
  purpose: string,
): Promise<Expected> {
  if ((await redis.getdel(`passkey:${challenge}`)) !== purpose) {
    throw new ORPCError("BAD_REQUEST", {
      message: "The passkey request expired. Try again.",
    });
  }

  return { challenge, ...relyingParty() };
}

/** Turns a failed WebAuthn check into a 400; anything else is a bug and stays a 500. */
export async function verified<T>(check: Promise<T>): Promise<T> {
  try {
    return await check;
  } catch (error) {
    if (error instanceof PasskeyError) {
      throw new ORPCError("BAD_REQUEST", {
        message: "The passkey could not be verified",
      });
    }

    throw error;
  }
}
