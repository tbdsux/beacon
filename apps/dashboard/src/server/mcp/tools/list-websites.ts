import { z } from "zod";
import { toSafeUser } from "../../auth/session";
import { listAccessibleWebsites } from "../../auth/website-access";
import { defineTool } from "../tool";

const LIMIT = 100;

export const listWebsites = defineTool({
  name: "list_websites",
  title: "List websites",
  description:
    "List the websites this API key can read, with the ID every other tool needs. Dates in the other tools use the website's timezone. trackingActive is false when an admin has paused tracking, which stops all new data.",
  input: z.strictObject({
    search: z
      .string()
      .max(200)
      .optional()
      .describe("Only websites whose name or domain contains this text."),
  }),
  run: async ({ search = "" }, { db, key }) => {
    const text = search.toLowerCase();
    const websites = (
      await listAccessibleWebsites({ db, user: toSafeUser(key.user) })
    ).filter(
      (w) =>
        (!key.websiteId || w.id === key.websiteId) &&
        `${w.name}\n${w.domain}`.toLowerCase().includes(text),
    );

    return {
      websites: websites.slice(0, LIMIT).map((w) => ({
        id: w.id,
        name: w.name,
        domain: w.domain,
        timeZone: w.timezone,
        trackingActive: w.isActive,
      })),
      ...(websites.length === 0 && {
        note: search
          ? "No website matches. Leave out search to list them all."
          : "This API key can't read any website: its owner has access to none, or lost it.",
      }),
      ...(websites.length > LIMIT && {
        note: `Showing ${LIMIT} of ${websites.length} websites. Use search to find the others.`,
      }),
    };
  },
});
