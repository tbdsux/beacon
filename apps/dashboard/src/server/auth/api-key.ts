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

/** The unexpired key with `scope` in `Authorization: Bearer bcn_…`, and its owner. */
async function findApiKey(request: Request, scope: ApiKeyScope) {
  const token = /^Bearer\s+(\S+)$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];

  if (!token) {
    throw new ApiAuthError(401, "Missing API key");
  }

  const key = await getServices().db.query.apiKeys.findFirst({
    where: eq(apiKeys.keyHash, hashToken(token)),
    with: { user: true },
  });

  if (!key || (key.expiresAt && key.expiresAt < new Date())) {
    throw new ApiAuthError(401, "Invalid or expired API key");
  }

  if (!key.scopes.includes(scope)) {
    throw new ApiAuthError(403, `API key lacks the ${scope} scope`);
  }

  return key;
}

export type ApiKey = Awaited<ReturnType<typeof findApiKey>>;

/** The website, if the key covers it and its owner still has `access` to it; else throws ApiAuthError. */
export async function requireKeyWebsite(
  key: ApiKey,
  websiteId: string,
  access: "view" | "manage",
) {
  if (key.websiteId && key.websiteId !== websiteId) {
    throw new ApiAuthError(403, "API key is limited to another website");
  }

  try {
    const { website } = await requireWebsite(
      { db: getServices().db, user: toSafeUser(key.user) },
      websiteId,
      access,
    );

    return website;
  } catch (error) {
    if (error instanceof ORPCError) {
      throw new ApiAuthError(403, "API key owner cannot access this website");
    }

    throw error;
  }
}

/** Counts one use of the key; true once it is over its limit. */
export function isKeyRateLimited(key: ApiKey): Promise<boolean> {
  return isRateLimited(getServices().redis, `api:${key.id}`, 120, 60);
}

async function recordUse(key: ApiKey) {
  if (await isKeyRateLimited(key)) {
    throw new ApiAuthError(429, "Rate limit exceeded");
  }

  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    await getServices()
      .db.update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, key.id));
  }
}

/** Validates `Authorization: Bearer bcn_…` for a scope and website, then rate-limits the key; throws ApiAuthError. */
export async function authenticateApiKey(
  request: Request,
  scope: ApiKeyScope,
  websiteId: string,
) {
  const key = await findApiKey(request, scope);

  await requireKeyWebsite(
    key,
    websiteId,
    scope.startsWith("write:") ? "manage" : "view",
  );
  await recordUse(key);

  return key;
}

/**
 * Like authenticateApiKey, for requests that name their websites later: it checks no website, so
 * call requireKeyWebsite before reading one.
 */
export async function authenticateApiKeyScope(
  request: Request,
  scope: ApiKeyScope,
) {
  const key = await findApiKey(request, scope);

  await recordUse(key);

  return key;
}

export function apiError(error: unknown): Response {
  if (error instanceof ApiAuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  console.error(error);

  return Response.json({ error: "Internal server error" }, { status: 500 });
}
