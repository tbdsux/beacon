# @beacon/db-postgres

The Drizzle schema, client and migrations for Beacon's app data: users, invites, sessions,
websites, members, API keys, goals, funnels, segments, alert rules, annotations, imports, Google
connections and system settings. Every table lives in the `app` Postgres schema. Analytics data is in
ClickHouse instead
([`@beacon/db-clickhouse`](../db-clickhouse/README.md)).

```ts
import { createDb, websites } from "@beacon/db-postgres";

const { db, pool } = createDb(process.env.POSTGRES_URL!);
```

## Migrations

Migrations in `migrations/` are generated from `src/schema` by drizzle-kit. Don't write or edit
them by hand. After changing the schema:

```bash
pnpm --filter @beacon/db-postgres db:generate
```

For SQL that Drizzle can't express, such as triggers, generate an empty migration and write the
SQL in it:

```bash
pnpm --filter @beacon/db-postgres exec drizzle-kit generate --custom --name <name>
```

Migrations are applied by the [migrate runner](../../infra/README.md#migrate) under a Postgres
advisory lock, so two deploys never migrate at once.

Some tables have triggers that send `NOTIFY ingest_config_changed`. The
[ingest service](../../services/ingest/README.md) listens for it and reloads its copy of
websites, API keys and tracking routes. If you add a table or column that ingest reads, add
the trigger in a custom migration too.
