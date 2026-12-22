import { alertRules } from "@beacon/db-postgres";
import { asc, inArray } from "drizzle-orm";
import {
  canManageWebsite,
  listAccessibleWebsites,
} from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

// Webhook URLs carry their secret (Slack/Discord/Telegram tokens), so viewers only see the origin.
const maskUrl = (target: string) =>
  URL.canParse(target) ? `${new URL(target).origin}/…` : "…";

export const list = authedProcedure.handler(async ({ context }) => {
  const sites = await listAccessibleWebsites(context);

  if (sites.length === 0) {
    return [];
  }

  const managed = new Set(
    sites.filter((s) => canManageWebsite(context.user, s)).map((s) => s.id),
  );
  const rules = await context.db.query.alertRules.findMany({
    where: inArray(
      alertRules.websiteId,
      sites.map((s) => s.id),
    ),
    with: {
      website: { columns: { name: true } },
      goal: { columns: { name: true } },
    },
    orderBy: asc(alertRules.createdAt),
  });

  return rules.map((rule) =>
    rule.channel !== "webhook" || managed.has(rule.websiteId)
      ? rule
      : {
          ...rule,
          config: { ...rule.config, target: maskUrl(rule.config.target) },
        },
  );
});
