import { getMetric, getOverview } from "@beacon/db-clickhouse";
import { alertRules, websites } from "@beacon/db-postgres";
import { enqueue, parseJobData } from "@beacon/queue";
import { UnrecoverableError, Worker } from "bullmq";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import type { WorkerDeps } from "../lib/deps";
import { deliverEmail, emailEnabled } from "../lib/mailer";
import { postWebhook } from "../lib/webhook";
import { checkVitalsRegressions } from "./vitals-regression";

const HOUR = 3_600_000;

async function loadRule({ db }: WorkerDeps, id: string) {
  const rule = await db.query.alertRules.findFirst({
    where: eq(alertRules.id, id),
    with: { website: true },
  });

  if (!rule) {
    throw new UnrecoverableError(`Alert rule ${id} no longer exists`);
  }

  return rule;
}

async function deliver(
  deps: WorkerDeps,
  alertRuleId: string,
  title: string,
  message: string,
) {
  const rule = await loadRule(deps, alertRuleId);

  if (rule.channel === "email") {
    await deliverEmail(deps, {
      to: rule.config.target,
      subject: title,
      text: message,
    });
  } else {
    await postWebhook(rule.config, title, message);
  }
}

async function dispatchDigests(deps: WorkerDeps) {
  const monday = new Date().getUTCDay() === 1;
  const today = new Date().toISOString().slice(0, 10);
  const email = await emailEnabled(deps);
  const rules = await deps.db
    .select({
      id: alertRules.id,
      channel: alertRules.channel,
      config: alertRules.config,
    })
    .from(alertRules)
    .innerJoin(websites, eq(websites.id, alertRules.websiteId))
    .where(
      and(
        eq(alertRules.type, "digest"),
        eq(alertRules.isActive, true),
        eq(websites.isActive, true),
      ),
    );
  const due = rules.filter(
    (r) =>
      (r.config.frequency !== "weekly" || monday) &&
      (r.channel !== "email" || email),
  );

  for (const rule of due) {
    await enqueue(
      deps.queues,
      "notifications",
      "send-digest-email",
      { alertRuleId: rule.id },
      {
        jobId: `digest-${rule.id}-${today}`,
      },
    );
  }

  return { dispatched: due.length };
}

async function sendDigest(deps: WorkerDeps, alertRuleId: string) {
  const rule = await loadRule(deps, alertRuleId);
  const days = rule.config.frequency === "weekly" ? 7 : 1;
  const to = new Date();
  const today = to.toISOString().slice(0, 10);

  // Paused while queued, or already sent today (a re-enqueued digest is a no-op).
  if (
    !rule.isActive ||
    !rule.website.isActive ||
    rule.lastTriggeredAt?.toISOString().slice(0, 10) === today
  ) {
    return { sent: false };
  }

  const from = new Date(to.getTime() - days * 24 * HOUR);
  const range = { websiteId: rule.websiteId, from, to };
  const [current, previous, pages, referrers] = await Promise.all([
    getOverview(deps.clickhouse, range),
    getOverview(deps.clickhouse, {
      ...range,
      from: new Date(from.getTime() - days * 24 * HOUR),
      to: from,
    }),
    getMetric(deps.clickhouse, { ...range, type: "pages", limit: 5 }),
    getMetric(deps.clickhouse, { ...range, type: "referrers", limit: 5 }),
  ]);
  const change = (a: number, b: number) =>
    b === 0 ? "" : ` (${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%)`;
  const period = days === 1 ? "Daily" : "Weekly";
  const message = [
    `${period} summary for ${rule.website.name} (${rule.website.domain})`,
    "",
    `Visitors: ${current.visitors}${change(current.visitors, previous.visitors)}`,
    `Pageviews: ${current.pageviews}${change(current.pageviews, previous.pageviews)}`,
    `Bounce rate: ${Math.round(current.bounceRate * 100)}%`,
    "",
    "Top pages:",
    ...pages.map((p) => `  ${p.value} — ${p.visitors}`),
    "",
    "Top referrers:",
    ...(referrers.length
      ? referrers.map((r) => `  ${r.value} — ${r.visitors}`)
      : ["  (none)"]),
    "",
    `${deps.env.APP_URL}/websites/${rule.websiteId}`,
  ].join("\n");

  await deliver(
    deps,
    rule.id,
    `${period} Beacon report: ${rule.website.name}`,
    message,
  );
  await deps.db
    .update(alertRules)
    .set({ lastTriggeredAt: new Date() })
    .where(eq(alertRules.id, rule.id));

  return { sent: true };
}

interface TrafficWindow {
  lastHour: number;
  avgHour: number;
  /** History behind avgHour; negative when the first pageview is within the last hour, null when none since the pause. */
  historySeconds: number | null;
  recent: number;
  week: number;
}

/**
 * Ingest drops events while a site is paused; this key holds when the worker last saw it paused.
 * shortcut: pauses no check sees (worker down, or shorter than ANOMALY_CRON) are not discounted; move to a websites.resumed_at column if that matters.
 */
const pausedKey = (websiteId: string) => `alerts:paused:${websiteId}`;

async function trafficWindow(
  deps: WorkerDeps,
  websiteId: string,
  hours: number,
  pausedAt: Date,
): Promise<TrafficWindow> {
  const [row] = await deps.clickhouse
    .query({
      query: `WITH greatest(now() - INTERVAL 169 HOUR, {pausedAt:DateTime64(3, 'UTC')}) AS since
        SELECT
          countIf(created_at >= now() - INTERVAL 1 HOUR) AS lastHour,
          -- Averaged over the hours since the first pageview after any pause, so young or resumed sites aren't diluted.
          dateDiff('second', minIfOrNull(created_at, created_at >= since), now() - INTERVAL 1 HOUR) AS historySeconds,
          countIf(created_at >= since AND created_at < now() - INTERVAL 1 HOUR) / greatest(1, historySeconds / 3600) AS avgHour,
          countIf(created_at >= now() - INTERVAL {hours:UInt32} HOUR) AS recent,
          count() AS week
        FROM analytics.events
        WHERE website_id = {websiteId:UUID} AND event_type = 1
          AND created_at >= now() - toIntervalHour(greatest(169, {hours:UInt32} + 1))`,
      query_params: { websiteId, hours, pausedAt },
      format: "JSONEachRow",
    })
    .then((r) => r.json<TrafficWindow>());

  return (
    row ?? { lastHour: 0, avgHour: 0, historySeconds: 0, recent: 0, week: 0 }
  );
}

/** Spike: last hour ≥ threshold × trailing 7-day hourly average. Zero traffic: no pageviews for `threshold` hours. */
export async function checkAnomalies(deps: WorkerDeps) {
  const rules = await deps.db.query.alertRules.findMany({
    where: eq(alertRules.isActive, true),
    with: { website: true },
  });
  const email = await emailEnabled(deps);
  const paused = await deps.db
    .select({ id: websites.id })
    .from(websites)
    .where(eq(websites.isActive, false));
  let fired = 0;

  // Kept for as long as any traffic window looks back (720h max zero-traffic threshold + 1), so the gap after a resume reads as neither an outage nor a quiet week.
  for (const { id } of paused) {
    await deps.connection.set(pausedKey(id), Date.now(), "EX", 721 * 3600);
  }

  // Email rules wait (cooldown untouched) while SMTP is not set up.
  for (const rule of rules.filter(
    (r) =>
      (r.type === "spike" || r.type === "zero_traffic") &&
      r.website.isActive &&
      (r.channel !== "email" || email),
  )) {
    const spike = rule.type === "spike";
    const threshold = rule.config.threshold ?? (spike ? 3 : 24);
    // Zero-traffic windows are whole hours; a fractional threshold must not round to 0.
    const hours = spike ? 1 : Math.max(1, Math.round(threshold));
    const cooldown = (spike ? 6 : hours) * HOUR;

    if (
      rule.lastTriggeredAt &&
      Date.now() - rule.lastTriggeredAt.getTime() < cooldown
    ) {
      continue;
    }

    const pausedAt = Number(
      await deps.connection.get(pausedKey(rule.websiteId)),
    );

    // Zero traffic: the whole window must postdate the pause.
    if (!spike && Date.now() - pausedAt < hours * HOUR) {
      continue;
    }

    const t = await trafficWindow(
      deps,
      rule.websiteId,
      hours,
      new Date(pausedAt),
    );
    // Spike: with under an hour of history, the average covers a partial hour or nothing.
    const triggered = spike
      ? (t.historySeconds ?? 0) >= 3600 &&
        t.lastHour >= 20 &&
        t.lastHour >= threshold * t.avgHour
      : t.recent === 0 && t.week > 0;

    if (!triggered) {
      continue;
    }

    const title = spike
      ? `Traffic spike on ${rule.website.name}`
      : `No traffic on ${rule.website.name}`;
    const message = spike
      ? `${t.lastHour} pageviews in the last hour vs. ${t.avgHour.toFixed(1)}/hour on average this week.`
      : `No pageviews recorded for ${hours} hours. Check that the site and tracker are up.`;

    // The id is keyed on the cooldown state we read, so a concurrent run or a retry
    // after a crash below adds the same job instead of a duplicate alert.
    await enqueue(
      deps.queues,
      "notifications",
      "deliver-alert",
      { alertRuleId: rule.id, title, message },
      {
        jobId: `alert-${rule.id}-${rule.lastTriggeredAt?.getTime() ?? 0}`,
      },
    );

    // Conditional claim: only one concurrent run starts the cooldown.
    const claimed = await deps.db
      .update(alertRules)
      .set({ lastTriggeredAt: new Date() })
      .where(
        and(
          eq(alertRules.id, rule.id),
          or(
            isNull(alertRules.lastTriggeredAt),
            lte(alertRules.lastTriggeredAt, new Date(Date.now() - cooldown)),
          ),
        ),
      )
      .returning({ id: alertRules.id });

    fired += claimed.length;
  }

  return { checked: rules.length, fired };
}

export function createNotificationsWorker(deps: WorkerDeps) {
  return new Worker(
    "notifications",
    async (job) => {
      switch (job.name) {
        case "dispatch-digests":
          parseJobData("notifications", "dispatch-digests", job.data);

          return dispatchDigests(deps);
        case "send-digest-email":
          return sendDigest(
            deps,
            parseJobData("notifications", "send-digest-email", job.data)
              .alertRuleId,
          );
        case "check-traffic-anomalies":
          parseJobData("notifications", "check-traffic-anomalies", job.data);

          return checkAnomalies(deps);
        case "check-vitals-regressions":
          parseJobData("notifications", "check-vitals-regressions", job.data);

          return checkVitalsRegressions(deps);
        case "deliver-alert": {
          const data = parseJobData("notifications", "deliver-alert", job.data);

          await deliver(deps, data.alertRuleId, data.title, data.message);

          return { delivered: true };
        }

        default:
          throw new UnrecoverableError(`Unknown notifications job ${job.name}`);
      }
    },
    { connection: deps.connection, concurrency: deps.env.WORKER_CONCURRENCY },
  );
}
