import { createHash } from "node:crypto";
import { apiKeys } from "@beacon/db-postgres";
import type { ApiKeyScope } from "@beacon/shared";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { getServices } from "../services";
import { isRateLimited } from "./rate-limit";
import { toSafeUser } from "./session";
import { requireWebsite } from "./website-access";

/** SHA-256 hex: the format the Go ingest service looks keys up by, so not mini-auth's base64url. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class ApiAuthError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Validates `Authorization: Bearer bcn_…` for a scope and website, then rate-limits the key; throws ApiAuthError. */
export async function authenticateApiKey(
  request: Request,
  scope: ApiKeyScope,
  websiteId: string,
) {
  const token = /^Bearer\s+(\S+)$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];

  if (!token) {
    throw new ApiAuthError(401, "Missing API key");
  }

  const { db, redis } = getServices();
  const key = await db.query.apiKeys.findFirst({
    where: eq(apiKeys.keyHash, hashToken(token)),
    with: { user: true },
  });

  if (!key || (key.expiresAt && key.expiresAt < new Date())) {
    throw new ApiAuthError(401, "Invalid or expired API key");
  }

  if (
    !key.scopes.includes(scope) ||
    (key.websiteId && key.websiteId !== websiteId)
  ) {
    throw new ApiAuthError(403, `API key lacks ${scope} for this website`);
  }

  try {
    await requireWebsite(
      { db, user: toSafeUser(key.user) },
      websiteId,
      scope.startsWith("write:") ? "manage" : "view",
    );
  } catch (error) {
    if (error instanceof ORPCError) {
      throw new ApiAuthError(403, "API key owner cannot access this website");
    }

    throw error;
  }

  if (await isRateLimited(redis, `api:${key.id}`, 120, 60)) {
    throw new ApiAuthError(429, "Rate limit exceeded");
  }

  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    await db
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, key.id));
  }

  return key;
}

export function apiError(error: unknown): Response {
  if (error instanceof ApiAuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  console.error(error);

  return Response.json({ error: "Internal server error" }, { status: 500 });
}
