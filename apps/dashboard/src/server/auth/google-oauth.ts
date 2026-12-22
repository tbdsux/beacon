import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { GOOGLE_SERVICES } from "@beacon/shared";
import type { Redis } from "ioredis";
import { z } from "zod";
import { env } from "../env";

const TTL_SECONDS = 600;

const pendingSchema = z.object({
  websiteId: z.uuid(),
  service: z.enum(GOOGLE_SERVICES),
  codeVerifier: z.string(),
});

type Pending = z.infer<typeof pendingSchema>;

const key = (nonce: string) => `google-oauth:${nonce}`;

const sign = (nonce: string, sessionId: string) =>
  createHmac("sha256", env().AUTH_SECRET)
    .update(`google-oauth:${nonce}:${sessionId}`)
    .digest("base64url");

/**
 * Starts a sign-in at Google. The website, the use and the PKCE verifier wait in Redis under a random
 * nonce; the browser only carries the nonce, signed for this session.
 */
export async function createGoogleState(
  redis: Redis,
  sessionId: string,
  input: Omit<Pending, "codeVerifier">,
): Promise<{ state: string; codeChallenge: string }> {
  const nonce = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");

  await redis.set(
    key(nonce),
    JSON.stringify({ ...input, codeVerifier }),
    "EX",
    TTL_SECONDS,
  );

  return {
    state: `${nonce}.${sign(nonce, sessionId)}`,
    codeChallenge: createHash("sha256")
      .update(codeVerifier)
      .digest("base64url"),
  };
}

/** What the sign-in was for, once: null for a forged, foreign, expired or already used state. */
export async function consumeGoogleState(
  redis: Redis,
  sessionId: string,
  state: string,
): Promise<Pending | null> {
  const [nonce = "", mac = ""] = state.split(".");
  const given = Buffer.from(mac);
  const expected = Buffer.from(sign(nonce, sessionId));

  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }

  const stored = await redis.getdel(key(nonce));

  return stored === null ? null : pendingSchema.parse(JSON.parse(stored));
}
