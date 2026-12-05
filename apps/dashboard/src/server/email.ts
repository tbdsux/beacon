import { systemSettings, type Db } from "@beacon/db-postgres";
import { isEmailConfigured } from "@beacon/shared/server";

export async function emailEnabled(db: Db): Promise<boolean> {
  const [settings] = await db.select().from(systemSettings);

  return settings !== undefined && isEmailConfigured(settings);
}

export const EMAIL_DISABLED_MESSAGE =
  "Email is off until a superadmin sets up SMTP under Settings";
