import { systemSettings, type Db } from "@beacon/db-postgres";

let setupCompleted = false;

/** Cached once true: setup can never be undone. */
export async function isSetupCompleted(db: Db): Promise<boolean> {
  if (setupCompleted) {
    return true;
  }

  const [row] = await db
    .select({ done: systemSettings.setupCompleted })
    .from(systemSettings)
    .limit(1);

  setupCompleted = row?.done ?? false;

  return setupCompleted;
}

export function markSetupCompleted() {
  setupCompleted = true;
}
