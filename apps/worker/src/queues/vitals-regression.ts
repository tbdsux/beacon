import {
  deployRange,
  getVitalChanges,
  type VitalChange,
} from "@beacon/db-clickhouse";
import { alertRules, annotations, nearestDeploys } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { DEPLOY_CATEGORY } from "@beacon/shared";
import { and, eq, gte, lte } from "drizzle-orm";
import type { WorkerDeps } from "../lib/deps";
import { emailEnabled } from "../lib/mailer";

const HOUR = 3_600_000;
/** A comparison closes after 7 days at the latest; the extra day is for a worker that was down. */
const LOOKBACK = 8 * 24 * HOUR;

/** Set once a rule is done with a deploy: it alerted, or the comparison closed without a reason to. */
const judgedKey = (ruleId: string, deployId: string) =>
  `alerts:vitals:${ruleId}:${deployId}`;

type Deploy = typeof annotations.$inferSelect;

/** Untrusted text (titles, paths) on one line, short enough for every channel. */
const clip = (text: string, max: number) =>
  text.replace(/\s+/g, " ").trim().slice(0, max);

function describeChange({ metric, before, after }: VitalChange): string {
  const format = (value: number | null) =>
    metric === "CLS" ? value?.toFixed(3) : `${Math.round(value ?? 0)} ms`;
  const percent =
    before && after ? ` (+${Math.round((after / before - 1) * 100)}%)` : "";

  return `${metric} p75 ${format(before)} → ${format(after)}${percent}`;
}

async function compare(deps: WorkerDeps, deploy: Deploy) {
  const { websiteId, occurredAt } = deploy;
  const range = deployRange(occurredAt, await nearestDeploys(deps.db, deploy));
  const { summary, routes } = await getVitalChanges(deps.clickhouse, {
    websiteId,
    from: range.from,
    to: range.to,
    deployedAt: occurredAt,
    strict: true,
  });
  const worse = summary.filter((s) => s.verdict === "worse");
  const metrics = new Set(worse.map((s) => s.metric));

  return {
    complete: range.complete,
    worse,
    pages: routes
      .filter((r) => r.verdict === "worse" && metrics.has(r.metric))
      .slice(0, 5),
  };
}

type Comparison = Awaited<ReturnType<typeof compare>>;

function alertText(
  { env }: WorkerDeps,
  site: { id: string; name: string },
  deploy: Deploy,
  { worse, pages }: Comparison,
) {
  const name = clip(deploy.title, 80);
  const subject = clip(deploy.description?.split("\n", 1)[0] ?? "", 200);
  const at = deploy.occurredAt.toISOString().slice(0, 16).replace("T", " ");

  return {
    title: `${worse.map((s) => s.metric).join(", ")} got worse on ${clip(site.name, 80)} after ${name}`,
    message: [
      `Deploy: ${name}${subject && subject !== name ? ` (${subject})` : ""}, ${at} UTC`,
      "",
      ...worse.map(describeChange),
      "",
      ...(pages.length > 0
        ? [
            "Worst pages:",
            ...pages.map((p) => `  ${clip(p.path, 100)}: ${describeChange(p)}`),
          ]
        : ["No single page stands out."]),
      "",
      `${env.APP_URL}/websites/${site.id}?tab=vitals&range=30d&deploy=${deploy.id}`,
    ].join("\n"),
  };
}

/** Alerts once per deploy when a p75 gets clearly worse after it, for deploys newer than the rule. */
export async function checkVitalsRegressions(deps: WorkerDeps) {
  const email = await emailEnabled(deps);
  const active = await deps.db.query.alertRules.findMany({
    where: and(
      eq(alertRules.type, "vitals_regression"),
      eq(alertRules.isActive, true),
    ),
    with: { website: true },
  });
  // Email rules wait, with their deploys unjudged, while SMTP is not set up.
  const rules = active.filter(
    (r) => r.website.isActive && (r.channel !== "email" || email),
  );
  // Rules for the same website share a deploy's comparison.
  const comparisons = new Map<string, Comparison>();
  const now = Date.now();
  let fired = 0;

  for (const rule of rules) {
    const deploys = await deps.db
      .select()
      .from(annotations)
      .where(
        and(
          eq(annotations.websiteId, rule.websiteId),
          eq(annotations.category, DEPLOY_CATEGORY),
          gte(
            annotations.occurredAt,
            new Date(Math.max(rule.createdAt.getTime(), now - LOOKBACK)),
          ),
          // The first hour runs on cold caches.
          lte(annotations.occurredAt, new Date(now - HOUR)),
        ),
      )
      .orderBy(annotations.occurredAt);

    for (const deploy of deploys) {
      const key = judgedKey(rule.id, deploy.id);

      if (await deps.connection.exists(key)) {
        continue;
      }

      const result =
        comparisons.get(deploy.id) ?? (await compare(deps, deploy));

      comparisons.set(deploy.id, result);

      if (result.worse.length > 0) {
        // The id is fixed per rule and deploy, so a concurrent run or a retry after a crash
        // below adds the same job instead of a duplicate alert.
        await enqueue(
          deps.queues,
          "notifications",
          "deliver-alert",
          {
            alertRuleId: rule.id,
            ...alertText(deps, rule.website, deploy, result),
          },
          { jobId: `alert-${rule.id}-${deploy.id}` },
        );
        await deps.db
          .update(alertRules)
          .set({ lastTriggeredAt: new Date() })
          .where(eq(alertRules.id, rule.id));
        fired++;
      } else if (!result.complete) {
        continue;
      }

      // Outlives the lookback, after which the deploy is not considered again.
      await deps.connection.set(key, 1, "EX", (LOOKBACK + 24 * HOUR) / 1000);
    }
  }

  return { checked: rules.length, fired };
}
