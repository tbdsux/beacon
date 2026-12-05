import { os, ORPCError } from "@orpc/server";
import { resolveSession, toSafeUser } from "./auth/session";
import { isSetupCompleted } from "./auth/setup";
import type { RequestContext } from "./context";
import { clientIp } from "./request";
import { getServices } from "./services";

const base = os.$context<RequestContext>();

/** Injects DB clients and request metadata. */
export const publicProcedure = base.use(({ context, next }) =>
  next({
    context: {
      ...getServices(),
      ip: clientIp(context.request),
      userAgent: context.request.headers.get("user-agent"),
    },
  }),
);

/** Only before the first superadmin exists. */
export const setupOnlyProcedure = publicProcedure.use(
  async ({ context, next }) => {
    if (await isSetupCompleted(context.db)) {
      throw new ORPCError("FORBIDDEN", {
        message: "Setup has already been completed",
      });
    }

    return next();
  },
);

/** Resolves the session when present (`user` may be null). Used by share-aware analytics. */
export const optionalAuthProcedure = publicProcedure.use(
  async ({ context, next }) => {
    const auth = await resolveSession(context.db, context.request);

    if (auth?.setCookie) {
      context.resHeaders.append("set-cookie", auth.setCookie);
    }

    return next({ context: { user: auth ? toSafeUser(auth.user) : null } });
  },
);

/** Valid session cookie required; refreshes sliding expiration. */
export const authedProcedure = publicProcedure.use(
  async ({ context, next }) => {
    const auth = await resolveSession(context.db, context.request);

    if (!auth) {
      throw new ORPCError("UNAUTHORIZED");
    }

    if (auth.setCookie) {
      context.resHeaders.append("set-cookie", auth.setCookie);
    }

    return next({
      context: { user: toSafeUser(auth.user), sessionId: auth.sessionId },
    });
  },
);

export const adminProcedure = authedProcedure.use(({ context, next }) => {
  if (context.user.role !== "superadmin" && context.user.role !== "admin") {
    throw new ORPCError("FORBIDDEN");
  }

  return next();
});

export const superadminProcedure = authedProcedure.use(({ context, next }) => {
  if (context.user.role !== "superadmin") {
    throw new ORPCError("FORBIDDEN");
  }

  return next();
});
