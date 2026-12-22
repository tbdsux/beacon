import { z } from "zod";

export const importJobs = {
  "run-import": z.object({ importId: z.uuid() }),
  /** Removes a deleted import's rows and its uploaded file. */
  "delete-import-data": z.object({ websiteId: z.uuid(), importId: z.uuid() }),
  /** Scheduled daily; enqueues one sync-search-console per connected website. */
  "dispatch-search-console": z.object({}),
  "sync-search-console": z.object({ linkId: z.uuid() }),
  "delete-search-data": z.object({ websiteId: z.uuid(), linkId: z.uuid() }),
};
