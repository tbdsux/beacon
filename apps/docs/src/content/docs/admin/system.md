---
title: System
description: Check ingest, storage and background jobs at a glance. Superadmins only.
---

**System** under Administration shows the health of every part of the stack.

![The System page with ingest status and counters, ClickHouse table sizes, Postgres and Redis usage, and the worker's queues.](../../../assets/screenshots/system.png)

| Card                 | Shows                                                                                                      |
| :------------------- | :--------------------------------------------------------------------------------------------------------- |
| **Go ingest**        | Whether ingest is ready, its uptime, and events buffered, accepted, flushed and dropped, and flush errors. |
| **ClickHouse**       | Rows and disk size of each table.                                                                          |
| **Postgres & Redis** | Database size, Redis memory and its eviction policy.                                                       |
| **Queues**           | For each worker queue: jobs waiting, active, completed, failed and delayed, and its cron schedules.        |

What to look for:

- **Dropped** events or **flush errors** going up mean ingest can't write to ClickHouse fast
  enough or at all. Check the ClickHouse container.
- **Buffered** near its limit means the queue is full, and new events get `503`. Raise
  `QUEUE_CAPACITY` or lower `FLUSH_INTERVAL_MS`.
- **Failed** jobs are retried 5 times with backoff. Ones that keep failing usually mean SMTP or a
  webhook is misconfigured. A failed [import](/dashboard/imports/) isn't listed here: the website's
  **Settings** tab says why it failed and has the **Retry** button.
- The Redis eviction policy should be `noeviction`, so queued jobs are never dropped.
