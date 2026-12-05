// @vitest-environment node
import { expect, it } from "vitest";
import { identify, init, page, track } from "./index.js";

it("is a no-op without window (SSR)", () => {
  expect(() => {
    track("server_render");
    identify("user_1");
    page("/x");
    init({ websiteId: "site-1" });
  }).not.toThrow();
});
