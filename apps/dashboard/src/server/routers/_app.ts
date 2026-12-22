import { alertsRouter } from "./alerts/_route";
import { analyticsRouter } from "./analytics/_route";
import { annotationsRouter } from "./annotations/_route";
import { apiKeysRouter } from "./api-keys/_route";
import { authRouter } from "./auth/_route";
import { exportsRouter } from "./exports/_route";
import { funnelsRouter } from "./funnels/_route";
import { goalsRouter } from "./goals/_route";
import { googleRouter } from "./google/_route";
import { importsRouter } from "./imports/_route";
import { invitesRouter } from "./invites/_route";
import { revenueRouter } from "./revenue/_route";
import { searchConsoleRouter } from "./search-console/_route";
import { segmentsRouter } from "./segments/_route";
import { settingsRouter } from "./settings/_route";
import { shareRouter } from "./share/_route";
import { systemRouter } from "./system/_route";
import { usersRouter } from "./users/_route";
import { websitesRouter } from "./websites/_route";

export const appRouter = {
  auth: authRouter,
  websites: websitesRouter,
  analytics: analyticsRouter,
  annotations: annotationsRouter,
  share: shareRouter,
  apiKeys: apiKeysRouter,
  funnels: funnelsRouter,
  exports: exportsRouter,
  alerts: alertsRouter,
  system: systemRouter,
  settings: settingsRouter,
  users: usersRouter,
  goals: goalsRouter,
  revenue: revenueRouter,
  segments: segmentsRouter,
  invites: invitesRouter,
  google: googleRouter,
  imports: importsRouter,
  searchConsole: searchConsoleRouter,
};

export type AppRouter = typeof appRouter;
