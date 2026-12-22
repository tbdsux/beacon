import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SafeUser } from "../../auth/session";
import { deployImpact } from "./deploy-impact";
import { vitalCauses } from "./vital-causes";

const WEBSITE_ID = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const DEPLOY_ID = "5a1d3c0f-9b4e-4d2f-8c8b-3e6f70819203";
const HOUR = 3_600_000;
const occurredAt = new Date(Date.now() - 100 * HOUR);
const me: SafeUser = {
  id: "me",
  email: "me@test.dev",
  name: "Me",
  role: "viewer",
  totpEnabled: false,
};
let user: SafeUser | null;
let ownerId: string;
let deploy: object | undefined;
const query = vi.fn((_: { query_params: Record<string, unknown> }) =>
  Promise.resolve({ json: () => Promise.resolve([]) }),
);

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        websites: {
          findFirst: () =>
            Promise.resolve({ id: WEBSITE_ID, ownerId, members: [] }),
        },
        annotations: { findFirst: () => Promise.resolve(deploy) },
      },
    },
    clickhouse: { query },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve(user && { user, sessionId: "s1" }),
  toSafeUser: (u: SafeUser) => u,
}));
vi.mock("@beacon/db-postgres", async (original) => ({
  ...(await original<object>()),
  nearestDeploys: () =>
    Promise.resolve({ previous: new Date(occurredAt.getTime() - 5 * HOUR) }),
}));

const options = {
  context: {
    request: new Request("http://localhost"),
    resHeaders: new Headers(),
  },
};
const compare = () =>
  call(
    deployImpact,
    { websiteId: WEBSITE_ID, annotationId: DEPLOY_ID },
    options,
  );
const causes = () =>
  call(
    vitalCauses,
    {
      websiteId: WEBSITE_ID,
      from: "2026-06-01T00:00:00Z",
      to: "2026-06-02T00:00:00Z",
    },
    options,
  );

describe("deployImpact and vitalCauses", () => {
  beforeEach(() => {
    user = me;
    ownerId = me.id;
    deploy = { id: DEPLOY_ID, title: "v2", description: null, occurredAt };
    query.mockClear();
  });

  it("compares equal windows that stop at the previous deploy", async () => {
    const result = await compare();

    expect(result.from).toEqual(new Date(occurredAt.getTime() - 5 * HOUR));
    expect(result.to).toEqual(new Date(occurredAt.getTime() + 5 * HOUR));
    expect(query.mock.calls[0]?.[0].query_params).toMatchObject({
      websiteId: WEBSITE_ID,
      from: result.from,
      to: result.to,
      deployedAt: occurredAt,
    });
  });

  it("refuses share visitors and other users before running a query", async () => {
    user = null;
    await expect(compare()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(causes()).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    user = me;
    ownerId = "someone-else";
    await expect(compare()).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(causes()).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(query).not.toHaveBeenCalled();
  });

  it("reports a deleted deploy", async () => {
    deploy = undefined;
    await expect(compare()).rejects.toThrow("Deploy not found");
  });
});
