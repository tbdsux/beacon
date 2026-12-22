import { z } from "zod";
import { listAnnotations } from "../../routers/annotations/_queries";
import { localTime, rangeInput, toQuery } from "../inputs";
import { defineWebsiteTool, websiteInput } from "../tool";

const LIMIT = 50;
const MAX_DESCRIPTION = 500;

export const listAnnotationsTool = defineWebsiteTool({
  name: "list_annotations",
  title: "List annotations",
  description:
    "List what the team marked on the website's chart, newest first: deploys, campaigns, outages. Check it when explaining a change, since a deploy just before a drop is a likely cause.",
  input: z.strictObject({ ...websiteInput, ...rangeInput }),
  untrusted: "Annotation texts, often commit messages sent by a deploy job,",
  run: async (args, website, { db }) => {
    const { query, period, timeZone } = toQuery(website, args);
    const rows = await listAnnotations(db, query, LIMIT + 1);

    return {
      period,
      annotations: rows.slice(0, LIMIT).map((a) => ({
        occurredAt: localTime(a.occurredAt.getTime(), timeZone),
        category: a.category,
        title: a.title,
        ...(a.description && {
          description:
            a.description.length > MAX_DESCRIPTION
              ? `${a.description.slice(0, MAX_DESCRIPTION)}…`
              : a.description,
        }),
      })),
      ...(rows.length > LIMIT && {
        note: `Only the newest ${LIMIT} are listed. Use a shorter period to see older ones.`,
      }),
    };
  },
});
