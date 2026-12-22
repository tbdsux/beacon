// Registers the `localhost` website that the apps in examples/ report to. Idempotent: an
// existing row (and any edits made to it in the dashboard) is left alone.
// Usage: pnpm --filter @beacon/scripts example-site
import { createDb, websites } from "@beacon/db-postgres";

// Hardcoded in every example app; change them together.
const EXAMPLE_WEBSITE_ID = "00000000-0000-4000-8000-00000000beac";

const { db, pool } = createDb(
  process.env.POSTGRES_URL ?? "postgres://beacon:beacon@localhost:5432/beacon",
  1,
);

try {
  const owner = await db.query.users.findFirst({
    columns: { id: true },
    orderBy: (users, { asc }) => asc(users.createdAt),
  });

  if (!owner) {
    throw new Error(
      "No users yet. Finish the dashboard setup at http://localhost:3000 first.",
    );
  }

  await db
    .insert(websites)
    .values({
      id: EXAMPLE_WEBSITE_ID,
      ownerId: owner.id,
      name: "Local examples",
      domain: "localhost",
      trackOutbound: true,
      trackDownloads: true,
      trackWebVitals: true,
      trackNotFound: true,
      trackForms: true,
      trackErrors: true,
    })
    .onConflictDoNothing();

  console.log(`Example website ready: ${EXAMPLE_WEBSITE_ID} (localhost)`);
} finally {
  await pool.end();
}
