import { systemSettings } from "@beacon/db-postgres";
import {
  isEmailConfigured,
  sendMail,
  type Mail,
  type SmtpSettings,
} from "@beacon/shared/server";
import { UnrecoverableError } from "bullmq";
import type { WorkerDeps } from "./deps";

/** SMTP settings are read per job, so changes in Settings apply without a restart. */
export async function loadSmtpSettings({
  db,
}: WorkerDeps): Promise<SmtpSettings | undefined> {
  const [settings] = await db.select().from(systemSettings);

  return settings;
}

export async function emailEnabled(deps: WorkerDeps): Promise<boolean> {
  const settings = await loadSmtpSettings(deps);

  return settings !== undefined && isEmailConfigured(settings);
}

export async function deliverEmail(
  deps: WorkerDeps,
  mail: Mail,
): Promise<void> {
  const settings = await loadSmtpSettings(deps);

  if (!settings || !isEmailConfigured(settings)) {
    throw new UnrecoverableError("Email is off: set up SMTP under Settings");
  }

  await sendMail(settings, deps.env.AUTH_SECRET, mail);
}
