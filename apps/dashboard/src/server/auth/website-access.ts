import { websiteMembers, websites, type Db } from "@beacon/db-postgres";
import { PROP_FILTER_PREFIX, type Filters } from "@beacon/shared";
import { ORPCError } from "@orpc/server";
import { eq, inArray, or } from "drizzle-orm";
import type { Redis } from "ioredis";
import { isRateLimited } from "./rate-limit";
import type { SafeUser } from "./session";
import { hasShareAccess } from "./share";

/** A share page view runs about 13 queries; this leaves room for brisk clicking. */
const SHARED_QUERIES_PER_MINUTE = 240;

interface AccessContext {
  db: Db;
  user: SafeUser;
}

/**
 * Superadmins manage every site. Others manage sites they own or administer as members,
 * and view sites where they are viewer members. Missing access looks like "not found".
 */
export async function requireWebsite(
  ctx: AccessContext,
  websiteId: string,
  access: "view" | "manage",
) {
  const website = await ctx.db.query.websites.findFirst({
    where: eq(websites.id, websiteId),
    with: { members: { where: eq(websiteMembers.userId, ctx.user.id) } },
  });
  const canManage =
    website !== undefined && canManageWebsite(ctx.user, website);
  const allowed =
    access === "manage"
      ? canManage
      : canManage || website?.members[0] !== undefined;

  if (!website || !allowed) {
    throw new ORPCError("NOT_FOUND", { message: "Website not found" });
  }

  return { website, canManage };
}

/** `site.members` must be filtered to the user, as both queries here do. */
export function canManageWebsite(
  user: SafeUser,
  site: { ownerId: string; members: { role: "admin" | "viewer" }[] },
): boolean {
  return (
    user.role === "superadmin" ||
    site.ownerId === user.id ||
    site.members[0]?.role === "admin"
  );
}

export async function listAccessibleWebsites(ctx: AccessContext) {
  const withMembership = {
    members: { where: eq(websiteMembers.userId, ctx.user.id) },
  };

  if (ctx.user.role === "superadmin") {
    return ctx.db.query.websites.findMany({
      with: withMembership,
      orderBy: websites.name,
    });
  }

  const memberships = ctx.db
    .select({ id: websiteMembers.websiteId })
    .from(websiteMembers)
    .where(eq(websiteMembers.userId, ctx.user.id));

  return ctx.db.query.websites.findMany({
    where: or(
      eq(websites.ownerId, ctx.user.id),
      inArray(websites.id, memberships),
    ),
    with: withMembership,
    orderBy: websites.name,
  });
}

/**
 * Analytics read access: a signed-in user who can view the site, or anyone (signed in or not)
 * holding the share cookie. `shared` marks the share path, which sees only the share page's panels:
 * no event properties, so no filters on them, and a per-address query limit since links are public.
 */
export async function requireAnalyticsAccess(
  ctx: {
    db: Db;
    redis: Redis;
    user: SafeUser | null;
    request: Request;
    ip: string;
  },
  websiteId: string,
  filters: Filters = {},
) {
  if (ctx.user) {
    try {
      const access = await requireWebsite(
        { db: ctx.db, user: ctx.user },
        websiteId,
        "view",
      );

      return { ...access, shared: false };
    } catch (error) {
      if (!(error instanceof ORPCError)) {
        throw error;
      }
    }
  }

  const website = await ctx.db.query.websites.findFirst({
    where: eq(websites.id, websiteId),
  });

  if (!website || !hasShareAccess(ctx.request, website)) {
    throw new ORPCError("NOT_FOUND", { message: "Website not found" });
  }

  if (Object.keys(filters).some((key) => key.startsWith(PROP_FILTER_PREFIX))) {
    throw new ORPCError("FORBIDDEN", {
      message: "Shared dashboards can't filter by event properties",
    });
  }

  if (
    await isRateLimited(
      ctx.redis,
      `share-analytics:${ctx.ip}`,
      SHARED_QUERIES_PER_MINUTE,
      60,
    )
  ) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Too many requests. Try again in a minute.",
    });
  }

  return { website, canManage: false, shared: true };
}
