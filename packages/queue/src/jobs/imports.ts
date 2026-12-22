import { z } from "zod";

export const importJobs = {
  "run-import": z.object({ importId: z.uuid() }),
  /** Removes a deleted import's rows and its uploaded file. */
  "delete-import-data": z.object({ websiteId: z.uuid(), importId: z.uuid() }),
};
