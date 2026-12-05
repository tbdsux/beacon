import { z } from "zod";

export const maintenanceJobs = {
  "prune-expired-sessions": z.object({}),
  "enforce-clickhouse-retention": z.object({}),
  "delete-website-analytics": z.object({ websiteId: z.uuid() }),
};
