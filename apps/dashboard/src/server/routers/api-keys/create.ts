import { randomBytes } from "node:crypto";
import { apiKeys } from "@beacon/db-postgres";
import { API_KEY_PREFIX } from "@beacon/shared";
import { ORPCError } from "@orpc/server";
import {
  API_KEY_EXPIRY,
  createApiKeyInputSchema,
} from "@/lib/schemas/api-keys";
import { hashToken } from "../../auth/session";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** The full key is returned once; only its prefix and SHA-256 hash are stored. */
export const create = authedProcedure
  .input(createApiKeyInputSchema)
  .handler(async ({ input, context }) => {
    const writes = input.scopes.some((s) => s.startsWith("write:"));

    // Global write keys are for admins; a viewer scopes write keys to a site they manage.
    if (!input.websiteId && writes && context.user.role === "viewer") {
      throw new ORPCError("FORBIDDEN", {
        message: "Pick a website you manage for keys with write scopes",
      });
    }

    if (input.websiteId) {
      await requireWebsite(
        context,
        input.websiteId,
        writes ? "manage" : "view",
      );
    }

    const key = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
    const days = API_KEY_EXPIRY[input.expiresIn];

    await context.db.insert(apiKeys).values({
      userId: context.user.id,
      websiteId: input.websiteId || null,
      name: input.name,
      scopes: input.scopes,
      keyPrefix: key.slice(0, 10),
      keyHash: hashToken(key),
      expiresAt:
        days === null ? null : new Date(Date.now() + days * 86_400_000),
    });

    return { key };
  });
