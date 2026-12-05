import type { z } from "zod";
import { exportJobs } from "./exports";
import { maintenanceJobs } from "./maintenance";
import { notificationJobs } from "./notifications";

export const JOB_SCHEMAS = {
  maintenance: maintenanceJobs,
  exports: exportJobs,
  notifications: notificationJobs,
};

export type QueueName = keyof typeof JOB_SCHEMAS;
export type JobName<Q extends QueueName> = keyof (typeof JOB_SCHEMAS)[Q] &
  string;
export type JobData<Q extends QueueName, N extends JobName<Q>> =
  (typeof JOB_SCHEMAS)[Q][N] extends z.ZodType<infer T> ? T : never;
