import { call } from "@orpc/server";
import { expect, it, vi } from "vitest";
import { list } from "./list";

const row = {
  id: "a1",
  title: "v2",
  description: "Fix the leak reported by Acme",
  category: "deploy",
  createdBy: "me",
};
let shared: boolean;

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({ limit: () => Promise.resolve([row]) }),
          }),
        }),
      }),
    },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve(null),
}));
vi.mock("../../auth/website-access", () => ({
  requireAnalyticsAccess: () => Promise.resolve({ shared }),
}));

const read = () =>
  call(
    list,
    {
      websiteId: "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192",
      from: "2026-06-01T00:00:00Z",
      to: "2026-06-02T00:00:00Z",
    },
    {
      context: {
        request: new Request("http://localhost"),
        resHeaders: new Headers(),
      },
    },
  );

it("keeps descriptions and authors, which may name people or bugs, off share links", async () => {
  shared = false;
  expect(await read()).toEqual([row]);

  shared = true;
  expect(await read()).toEqual([
    { ...row, description: null, createdBy: null },
  ]);
});
