import { randomUUID } from "node:crypto";
import { EventType, type Filters } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testSite, testUrl } from "./clickhouse-fixture";
import {
  getJourneyPages,
  getPageJourney,
  getTopPaths,
  MAX_PATH_PAGES,
} from "./journeys";

const day = {
  from: new Date("2026-06-01T00:00:00Z"),
  to: new Date("2026-06-02T00:00:00Z"),
};
const is = (value: string) => ({ op: "is" as const, values: [value] });

/** Pageviews a second apart, from `10:00:00`. */
const pages = (visit: string, ...paths: string[]) =>
  paths.map((url_path, i) => ({
    visit,
    url_path,
    at: new Date(Date.UTC(2026, 5, 1, 10, 0, i)).toISOString(),
  }));

describe("journey queries", () => {
  it("bind the page and spill to disk", async () => {
    const calls: { query: string; query_params: Record<string, unknown> }[] =
      [];
    const ch = {
      query: (args: (typeof calls)[number]) => {
        calls.push(args);

        return Promise.resolve({ json: () => Promise.resolve([]) });
      },
    } as unknown as ClickHouseClient;
    const q = { websiteId: randomUUID(), ...day, limit: 10 };

    expect(await getPageJourney(ch, { ...q, page: "/a' OR 1" })).toEqual({
      visits: 0,
      entered: 0,
      left: 0,
      before: [],
      after: [],
    });
    expect(await getTopPaths(ch, q)).toEqual({
      visits: 0,
      singlePage: 0,
      paths: [],
    });
    expect(await getJourneyPages(ch, q)).toEqual([]);

    for (const { query } of calls) {
      expect(query).not.toContain("/a'");
      expect(query).toContain("max_bytes_before_external_group_by");
      expect(query).toContain(`event_type = ${EventType.Pageview}`);
    }

    expect(calls[0]?.query_params.page).toBe("/a' OR 1");
  });
});

describe.skipIf(!testUrl)("journeys in ClickHouse", () => {
  let site: ReturnType<typeof testSite>;

  beforeAll(async () => {
    site = testSite();

    const at = "2026-06-01T10:00:00.500Z";

    await site.insert([
      ...pages("simple", "/", "/pricing", "/docs"),
      // Reloads and repeats in a row count once; coming back later does not.
      ...pages("reload", "/", "/", "/pricing", "/pricing", "/"),
      ...pages("single", "/pricing", "/pricing"),
      ...pages("back", "/docs", "/", "/pricing", "/blog", "/pricing", "/new"),
      // /b was stored first, at the same millisecond as /a.
      { visit: "tie", at, url_path: "/b" },
      { visit: "tie", at, url_path: "/a" },
      { visit: "tie", at: "2026-06-01T10:00:01Z", url_path: "/pricing" },
      // Other event types are not steps, wherever they fall in the visit.
      {
        visit: "simple",
        at: "2026-06-01T10:00:01.500Z",
        event_type: EventType.Custom,
        event_name: "signup",
        url_path: "/custom",
      },
      {
        visit: "simple",
        at: "2026-06-01T10:00:09Z",
        event_type: 6,
        url_path: "/engaged",
      },
      // No page: a server event's visit has no journey.
      {
        visit: "server",
        at,
        event_type: EventType.Custom,
        event_name: "signup",
      },
      { visit: "nopath", at, url_path: "" },
      { visit: "early", at: "2026-05-31T23:59:59.999Z", url_path: "/pricing" },
      { visit: "late", at: "2026-06-02T00:00:00Z", url_path: "/pricing" },
      { visit: "other", at, url_path: "/pricing", website_id: randomUUID() },
    ]);
  });

  afterAll(() => site.close());

  const q = () => ({ websiteId: site.websiteId, ...day, limit: 10 });

  it("counts each visit once per neighbouring page", async () => {
    expect(await getPageJourney(site.ch, { ...q(), page: "/pricing" })).toEqual(
      {
        visits: 5,
        entered: 1,
        left: 2,
        before: [
          { path: "/", visits: 3 },
          { path: "/b", visits: 1 },
          { path: "/blog", visits: 1 },
        ],
        after: [
          { path: "/", visits: 1 },
          { path: "/blog", visits: 1 },
          { path: "/docs", visits: 1 },
          { path: "/new", visits: 1 },
        ],
      },
    );
  });

  it("agrees with itself when walked the other way", async () => {
    const home = await getPageJourney(site.ch, { ...q(), page: "/" });

    expect(home).toMatchObject({ visits: 3, entered: 2, left: 1 });
    expect(home.after).toEqual([{ path: "/pricing", visits: 3 }]);
  });

  it("limits neighbours but not the entered and left counts", async () => {
    const journey = await getPageJourney(site.ch, {
      ...q(),
      page: "/pricing",
      limit: 1,
    });

    expect(journey).toMatchObject({ visits: 5, entered: 1, left: 2 });
    expect(journey.before).toHaveLength(1);
    expect(journey.after).toHaveLength(1);
  });

  it("lets filters pick visits and keeps their whole path", async () => {
    const blog = await getPageJourney(site.ch, {
      ...q(),
      page: "/pricing",
      filters: { path: is("/blog") },
    });

    expect(blog.visits).toBe(1);
    expect(blog.before.map((p) => p.path)).toEqual(["/", "/blog"]);
    expect(blog.after.map((p) => p.path)).toEqual(["/blog", "/new"]);

    // A filter on another event type still finds the visit's pages.
    expect(
      await getTopPaths(site.ch, { ...q(), filters: { event: is("signup") } }),
    ).toEqual({
      visits: 1,
      singlePage: 0,
      paths: [{ pages: ["/", "/pricing", "/docs"], visits: 1 }],
    });
  });

  it("follows a visit across a local midnight inside a UTC hour", async () => {
    await site.insert([
      { visit: "midnight", at: "2026-07-01T18:20:00Z", url_path: "/start" },
      { visit: "midnight", at: "2026-07-01T18:40:00Z", url_path: "/docs" },
      { visit: "before", at: "2026-07-01T18:10:00Z", url_path: "/docs" },
    ]);

    // A day in Kolkata starts at 18:30 UTC.
    const journey = await getPageJourney(site.ch, {
      websiteId: site.websiteId,
      from: new Date("2026-07-01T18:30:00Z"),
      to: new Date("2026-07-02T18:30:00Z"),
      page: "/docs",
      limit: 10,
    });

    expect(journey).toMatchObject({
      visits: 1,
      entered: 0,
      before: [{ path: "/start", visits: 1 }],
    });
  });

  it("lists the pages of the visits that filters pick, matching ones first", async () => {
    const pagesOf = (filters?: Filters, limit = 10) =>
      getJourneyPages(site.ch, {
        ...q(),
        limit,
        ...(filters ? { filters } : {}),
      });

    // By visits: /pricing 5, / 3, /docs 2, then one each.
    expect(await pagesOf()).toEqual([
      "/pricing",
      "/",
      "/docs",
      "/a",
      "/b",
      "/blog",
      "/new",
    ]);
    expect(await pagesOf(undefined, 2)).toEqual(["/pricing", "/"]);
    // No pageview matches this one, but a visit does.
    expect(await pagesOf({ event: is("signup") })).toEqual([
      "/",
      "/docs",
      "/pricing",
    ]);
    // The page looked for comes first, however many visits its neighbours have.
    expect((await pagesOf({ path: is("/new") }))[0]).toBe("/new");
    expect(await pagesOf({ path: is("/nowhere") })).toEqual([]);
  });

  it("lists the first pages of visits and counts one-page visits apart", async () => {
    await site.insert(pages("again", "/", "/pricing", "/docs"));

    expect(await getTopPaths(site.ch, q())).toEqual({
      visits: 6,
      singlePage: 1,
      paths: [
        { pages: ["/", "/pricing", "/docs"], visits: 2 },
        { pages: ["/", "/pricing", "/"], visits: 1 },
        { pages: ["/a", "/b", "/pricing"], visits: 1 },
        // The first four of six.
        { pages: ["/docs", "/", "/pricing", "/blog"], visits: 1 },
      ],
    });
    expect((await getTopPaths(site.ch, { ...q(), limit: 1 })).paths).toEqual([
      { pages: ["/", "/pricing", "/docs"], visits: 2 },
    ]);
  });

  it("caps a runaway visit but still knows where it ended", async () => {
    const steps = Array.from({ length: MAX_PATH_PAGES + 50 }, (_, i) =>
      i % 2 === 0 ? "/x" : "/y",
    );

    await site.insert(pages("runaway", ...steps, "/end"));

    expect(
      await getPageJourney(site.ch, { ...q(), page: "/end" }),
    ).toMatchObject({ visits: 1, entered: 0, left: 1, before: [] });
    expect(await getPageJourney(site.ch, { ...q(), page: "/x" })).toEqual({
      visits: 1,
      entered: 1,
      left: 0,
      before: [{ path: "/y", visits: 1 }],
      after: [{ path: "/y", visits: 1 }],
    });
  });
});
