import { systemSettings } from "@beacon/db-postgres";
import { createServerFn } from "@tanstack/react-start";
import { appendResponseHeader, getRequest } from "@tanstack/react-start/server";
import { parseCookie } from "cookie";
import { resolveSession, toSafeUser } from "../auth/session";
import { isSetupCompleted } from "../auth/setup";
import { getServices } from "../services";

/** Route guard data; safe to call from loaders on both server and client. */
export const getAuthState = createServerFn({ method: "GET" }).handler(
  async () => {
    const { db } = getServices();

    if (!(await isSetupCompleted(db))) {
      return { setupRequired: true, user: null, instanceName: "Beacon" };
    }

    const request = getRequest();
    const [auth, settings] = await Promise.all([
      resolveSession(db, request),
      db
        .select({ instanceName: systemSettings.instanceName })
        .from(systemSettings),
    ]);

    // Page loads are often the only request on a visit; without this the extended session's cookie is lost.
    if (auth?.setCookie) {
      appendResponseHeader("set-cookie", auth.setCookie);
    }

    return {
      setupRequired: false,
      user: auth ? toSafeUser(auth.user) : null,
      instanceName: settings[0]?.instanceName ?? "Beacon",
      // Written by shadcn's SidebarProvider; read here so SSR renders the saved width.
      sidebarOpen:
        parseCookie(request.headers.get("cookie") ?? "").sidebar_state !==
        "false",
    };
  },
);
