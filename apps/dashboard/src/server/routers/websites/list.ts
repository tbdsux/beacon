import { getWebsiteSummaries } from "@beacon/db-clickhouse";
import {
  canManageWebsite,
  listAccessibleWebsites,
} from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const list = authedProcedure.handler(async ({ context }) => {
  const sites = await listAccessibleWebsites(context);
  const stats = await getWebsiteSummaries(
    context.clickhouse,
    sites.map((s) => s.id),
  );
  const byId = new Map(stats.map((s) => [s.websiteId, s]));

  return sites.map((site) => ({
    id: site.id,
    name: site.name,
    domain: site.domain,
    isActive: site.isActive,
    ownerId: site.ownerId,
    canManage: canManageWebsite(context.user, site),
    pageviews24h: byId.get(site.id)?.pageviews ?? 0,
    visitors24h: byId.get(site.id)?.visitors ?? 0,
  }));
});
