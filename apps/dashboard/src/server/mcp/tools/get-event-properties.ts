import { getEventProperties } from "@beacon/db-clickhouse";
import { z } from "zod";
import { eventNameSchema } from "@/lib/schemas/analytics";
import { filtersInput, rangeInput, toQuery } from "../inputs";
import { defineWebsiteTool, websiteInput } from "../tool";

/** getEventProperties returns at most this many rows. */
const LIMIT = 100;

export const getEventPropertiesTool = defineWebsiteTool({
  name: "get_event_properties",
  title: "Get event properties",
  description:
    "Get the property names and values sent with one custom event, and how often each was sent, for example which plan people picked in signup_clicked. For event names and totals, call get_breakdown with type events.",
  input: z.strictObject({
    ...websiteInput,
    eventName: eventNameSchema.describe("The exact event name."),
    ...rangeInput,
    ...filtersInput,
  }),
  untrusted: "The keys and values in rows",
  run: async (args, website, { clickhouse }) => {
    const { query, period } = toQuery(website, args);
    const rows = await getEventProperties(clickhouse, {
      ...query,
      eventName: args.eventName,
    });

    return {
      period,
      rows,
      ...(rows.length === 0 && {
        note: "No properties found. The event has none, or it was not sent in this period: get_breakdown with type events lists the names that were.",
      }),
      ...(rows.length >= LIMIT && {
        note: `Only the ${LIMIT} most frequent are listed. Use a shorter period or filters to see others.`,
      }),
    };
  },
});
